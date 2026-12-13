import type { IncomingMessage, ServerResponse } from "node:http";
import OpenAI from "openai";
import { createParser, generateSystemPrompt, type LibrarySpec, type ParseResult } from "@openuidev/lang-core";
import openuiSpec from "../src/lib/openui.spec.json" with { type: "json" };
import { exhibitPromptOptions } from "../src/lib/prompt-options";
import {
  buildDeterministicOpenUIProgram,
  sanitizeExhibitCopy,
  type CompactExhibitItem,
} from "../src/lib/exhibitRegistry";

const MAX_BODY_BYTES = 128 * 1024;
const GATEWAY_BASE_URL = "https://api.thesys.dev/v1";
const AUTOFIX_BASE_URL = "https://api.thesys.dev/v1/autofix";
const DEFAULT_GATEWAY_MODEL = "google/gemini-3.6-flash-free";

function sendText(res: ServerResponse, status: number, text: string, source: string) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-OpenUI-Source", source);
  res.end(text);
}

function isValidOpenUIProgram(result: ParseResult): boolean {
  return (
    !result.meta.incomplete &&
    result.meta.errors.length === 0 &&
    result.meta.unresolved.length === 0 &&
    result.meta.orphaned.length === 0 &&
    result.root !== null
  );
}

function stripBannedOutput(program: string): string {
  // Keep OpenUI Lang syntax intact while sanitizing exclamation marks inside string literals
  return sanitizeExhibitCopy(program.replace(/\r\n/g, "\n"));
}

async function readLimitedJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maybeReq = req as IncomingMessage & { body?: unknown };
  if (maybeReq.body && typeof maybeReq.body === "object") {
    return maybeReq.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_BODY_BYTES) {
      throw new Error("Request body too large.");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function buildUserMessage(prompt: string, items: CompactExhibitItem[]): string {
  const compactForModel = items.slice(0, 32).map((i) => ({
    id: i.id,
    title: i.title,
    tags: i.tags.slice(0, 6),
    era: i.era,
    thought: i.thought.slice(0, 200),
    hasAudio: i.hasAudio,
    links: i.links?.slice(0, 4),
  }));

  return JSON.stringify({
    prompt: prompt.slice(0, 400) || "All studies",
    artifacts: compactForModel,
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method && req.method !== "POST") {
    sendText(res, 405, "", "error");
    return;
  }

  let prompt = "";
  let items: CompactExhibitItem[] = [];

  try {
    const body = await readLimitedJsonBody(req);
    prompt = typeof body.prompt === "string" ? body.prompt : "";
    if (Array.isArray(body.items)) {
      items = body.items.filter(
        (x): x is CompactExhibitItem =>
          Boolean(x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string"),
      );
    }
  } catch {
    sendText(res, 400, "", "invalid");
    return;
  }

  const fallbackProgram = buildDeterministicOpenUIProgram(prompt, items);
  if (items.length === 0) {
    sendText(res, 200, fallbackProgram, "fallback");
    return;
  }

  const thesysKey = process.env.THESYS_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const useDirectProvider = process.env.OPENUI_DIRECT_PROVIDER === "true" && Boolean(openaiKey);

  const spec = openuiSpec as unknown as LibrarySpec;
  const parser = createParser(spec.schema, spec.root);
  const userMessage = buildUserMessage(prompt, items);

  // 1. Primary path: OpenUI Gateway (cloud: true) — validates & corrects OpenUI Lang in flight + Reliability telemetry
  if (thesysKey && !useDirectProvider) {
    const abortController = new AbortController();
    req.on("close", () => abortController.abort());

    try {
      const gateway = new OpenAI({
        apiKey: thesysKey,
        baseURL: GATEWAY_BASE_URL,
      });

      const systemPrompt = generateSystemPrompt({
        cloud: true,
        library: spec,
        promptOptions: exhibitPromptOptions,
      });

      const model = process.env.OPENUI_MODEL?.trim() || DEFAULT_GATEWAY_MODEL;
      const completion = await gateway.chat.completions.create(
        {
          model,
          temperature: 0.3,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          stream: true,
        },
        { signal: abortController.signal },
      );

      res.statusCode = 200;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("X-OpenUI-Source", "gateway");

      let streamed = "";
      for await (const chunk of completion) {
        const delta = chunk.choices[0]?.delta?.content;
        if (delta) {
          streamed += delta;
          res.write(delta);
        }
      }

      if (!streamed.trim()) {
        res.write(fallbackProgram);
      }
      res.end();
      return;
    } catch {
      if (res.headersSent) {
        res.end();
        return;
      }
      sendText(res, 200, fallbackProgram, "fallback");
      return;
    }
  }

  // 2. Direct provider path with local parser validation + optional OpenUI Autofix repair
  if (openaiKey) {
    try {
      const openai = new OpenAI({ apiKey: openaiKey });
      const systemPrompt = generateSystemPrompt({
        library: spec,
        promptOptions: exhibitPromptOptions,
      });
      const model = (process.env.OPENUI_MODEL?.trim() || "gpt-4o-mini").replace(/^openai\//, "");

      const completion = await openai.chat.completions.create(
        {
          model,
          temperature: 0.3,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
        },
        { signal: AbortSignal.timeout(7000) },
      );

      let program = completion.choices[0]?.message?.content?.trim() || "";
      if (!program) {
        sendText(res, 200, fallbackProgram, "fallback");
        return;
      }

      let parsed = parser.parse(program);
      if (!isValidOpenUIProgram(parsed) && thesysKey) {
        // Attempt OpenUI Autofix repair when THESYS_API_KEY is available
        const autofixClient = new OpenAI({
          apiKey: thesysKey,
          baseURL: AUTOFIX_BASE_URL,
        });
        const cloudPrompt = generateSystemPrompt({
          cloud: true,
          library: spec,
          promptOptions: exhibitPromptOptions,
        });
        const fixed = await autofixClient.chat.completions.create(
          {
            model,
            messages: [
              { role: "system", content: cloudPrompt },
              { role: "user", content: userMessage },
              { role: "assistant", content: program },
            ],
          },
          { signal: AbortSignal.timeout(5000) },
        );
        const repaired = fixed.choices[0]?.message?.content?.trim();
        if (repaired) {
          program = repaired;
          parsed = parser.parse(program);
        }
      }

      if (!isValidOpenUIProgram(parsed)) {
        sendText(res, 200, fallbackProgram, "fallback");
        return;
      }

      sendText(res, 200, stripBannedOutput(program), thesysKey ? "autofix" : "direct");
      return;
    } catch {
      sendText(res, 200, fallbackProgram, "fallback");
      return;
    }
  }

  // 3. Offline / no-key silent fallback
  sendText(res, 200, fallbackProgram, "fallback");
}
