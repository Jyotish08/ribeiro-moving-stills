import type { IncomingMessage, ServerResponse } from "node:http";
import OpenAI from "openai";
import {
  createParser,
  generateSystemPrompt,
  type LibrarySpec,
  type ParseResult,
  type PromptOptions,
} from "@openuidev/lang-core";
import openuiSpec from "../src/lib/openui.spec.json" with { type: "json" };

export interface CompactExhibitArtifact {
  id: string;
  title: string;
  tags: string[];
  era: string;
  thought: string;
  hasAudio: boolean;
  mediaUrl?: string;
  waveformPeaks?: number[];
  links?: Array<{ url: string; title: string; domain: string; platform?: string }>;
}

const MAX_BODY_BYTES = 128 * 1024;
const GATEWAY_BASE_URL = "https://api.thesys.dev/v1";
const AUTOFIX_BASE_URL = "https://api.thesys.dev/v1/autofix";
const DEFAULT_GATEWAY_MODEL = "google/gemini-3.6-flash-free";

const BANNED_WORDS = [
  "tapestry",
  "curated journey",
  "unleash",
  "elevate",
  "seamless",
  "breakthroughs",
  "dive into",
];

const EXHIBIT_PROMPT_OPTIONS: PromptOptions = {
  preamble:
    "You arrange a quiet personal exhibition from the user's supplied artifacts. Only reference artifact IDs and links present in the supplied context.",
  additionalRules: [
    "Start every response with root = Exhibition([...]) so the layout streams top-to-bottom.",
    "Write like a quiet, honest person. Never use exclamation marks.",
    "Never use the words tapestry, curated journey, unleash, elevate, seamless, breakthroughs, or dive into.",
    "Include at most one VoiceSpotlight for an artifact that has hasAudio: true, one ArtifactGrid of matching artifact IDs, and one MilestoneRow only when links exist.",
  ],
  examples: [
    `root = Exhibition([header, voice, grid])
header = ExhibitionHeader("Systems and code", "Interfaces and working notes kept close to when they ran.")
voice = VoiceSpotlight("moodboard-os", "A moodboard that feels like a tiny operating system.")
grid = ArtifactGrid(["moodboard-os", "static-bloom"])`,
  ],
};

function sanitizeCopy(text: string): string {
  let clean = text.replace(/!/g, ".");
  for (const word of BANNED_WORDS) {
    clean = clean.replace(new RegExp(word, "gi"), "");
  }
  return clean.replace(/\s{2,}/g, " ").trim();
}

function buildFallbackProgram(prompt: string, items: CompactExhibitArtifact[]): string {
  const q = prompt.trim().toLowerCase();
  let matched = items;
  let title = "Selected studies";
  let note = "A quiet arrangement drawn from public pieces on hand.";

  if (q.includes("system") || q.includes("code") || q.includes("build")) {
    title = "Systems and code";
    note = "Interfaces, prototypes, and working notes kept close to when they ran.";
    const filtered = items.filter((i) =>
      [i.title, i.era, i.thought, ...i.tags]
        .join(" ")
        .toLowerCase()
        .match(/code|web|ui|os|system|react|build|moodboard/),
    );
    if (filtered.length > 0) matched = filtered;
  } else if (q.includes("visual") || q.includes("sketch") || q.includes("image") || q.includes("paint")) {
    title = "Visual studies and sketches";
    note = "Frames, paint, and unfinished optical experiments.";
    const filtered = items.filter((i) =>
      [i.title, i.era, i.thought, ...i.tags]
        .join(" ")
        .toLowerCase()
        .match(/image|video|paint|tarot|flower|static|visual|sketch/),
    );
    if (filtered.length > 0) matched = filtered;
  } else if (q.includes("evolv") || q.includes("think") || q.includes("drift") || q.includes("revisit")) {
    title = "How the thinking shifted";
    note = "Pieces where an early voice note stayed beside what followed.";
    const filtered = items.filter((i) => i.hasAudio);
    if (filtered.length > 0) matched = filtered;
  } else if (q.includes("late") || q.includes("night") || q.includes("spark")) {
    title = "Late-night sparks";
    note = "Notes recorded past midnight before daylight edited them.";
    const filtered = items.filter((i) =>
      [i.title, i.era, i.thought, ...i.tags]
        .join(" ")
        .toLowerCase()
        .match(/night|2am|spark|sleep|wire|small hours/),
    );
    if (filtered.length > 0) matched = filtered;
  } else if (q) {
    const terms = q.split(/\s+/).filter((t) => t.length > 2);
    if (terms.length > 0) {
      const filtered = items.filter((i) => {
        const hay = [i.title, i.era, i.thought, ...i.tags].join(" ").toLowerCase();
        return terms.some((t) => hay.includes(t));
      });
      if (filtered.length > 0) matched = filtered;
    }
    title = sanitizeCopy(prompt.trim().slice(0, 64)) || "Selected studies";
    note = "Filtered directly from the public pieces on hand.";
  }

  const childNames: string[] = ["header"];
  const lines: string[] = [
    `header = ExhibitionHeader(${JSON.stringify(sanitizeCopy(title))}, ${JSON.stringify(sanitizeCopy(note))})`,
  ];

  const voice = matched.find((i) => i.hasAudio) ?? items.find((i) => i.hasAudio);
  if (voice) {
    childNames.push("voice");
    const quote = voice.thought ? sanitizeCopy(voice.thought) : "";
    lines.push(
      quote
        ? `voice = VoiceSpotlight(${JSON.stringify(voice.id)}, ${JSON.stringify(quote)})`
        : `voice = VoiceSpotlight(${JSON.stringify(voice.id)})`,
    );
  }

  if (matched.length > 0) {
    childNames.push("grid");
    lines.push(`grid = ArtifactGrid(${JSON.stringify(matched.map((m) => m.id))})`);
  }

  const links = matched.flatMap((m) => m.links ?? []).slice(0, 6);
  if (links.length > 0) {
    const itemRefs: string[] = [];
    links.forEach((it, idx) => {
      const refName = `milestone${idx + 1}`;
      itemRefs.push(refName);
      if (it.platform) {
        lines.push(
          `${refName} = MilestoneItem(${JSON.stringify(it.url)}, ${JSON.stringify(sanitizeCopy(it.title || it.domain))}, ${JSON.stringify(it.domain)}, ${JSON.stringify(it.platform)})`,
        );
      } else {
        lines.push(
          `${refName} = MilestoneItem(${JSON.stringify(it.url)}, ${JSON.stringify(sanitizeCopy(it.title || it.domain))}, ${JSON.stringify(it.domain)})`,
        );
      }
    });
    childNames.push("milestones");
    lines.push(`milestones = MilestoneRow([${itemRefs.join(", ")}])`);
  }

  return [`root = Exhibition([${childNames.join(", ")}])`, ...lines].join("\n");
}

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

function buildUserMessage(prompt: string, items: CompactExhibitArtifact[]): string {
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
  let items: CompactExhibitArtifact[] = [];

  try {
    const body = await readLimitedJsonBody(req);
    prompt = typeof body.prompt === "string" ? body.prompt : "";
    if (Array.isArray(body.items)) {
      items = body.items.filter(
        (x): x is CompactExhibitArtifact =>
          Boolean(x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string"),
      );
    }
  } catch {
    sendText(res, 400, "", "invalid");
    return;
  }

  const fallbackProgram = buildFallbackProgram(prompt, items);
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

  // 1. Primary path: OpenUI Gateway (cloud: true)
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
        promptOptions: EXHIBIT_PROMPT_OPTIONS,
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
        promptOptions: EXHIBIT_PROMPT_OPTIONS,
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
        const autofixClient = new OpenAI({
          apiKey: thesysKey,
          baseURL: AUTOFIX_BASE_URL,
        });
        const cloudPrompt = generateSystemPrompt({
          cloud: true,
          library: spec,
          promptOptions: EXHIBIT_PROMPT_OPTIONS,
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

      sendText(res, 200, sanitizeCopy(program.replace(/\r\n/g, "\n")), thesysKey ? "autofix" : "direct");
      return;
    } catch {
      sendText(res, 200, fallbackProgram, "fallback");
      return;
    }
  }

  // 3. Offline / no-key silent fallback
  sendText(res, 200, fallbackProgram, "fallback");
}
