import type { IncomingMessage, ServerResponse } from "node:http";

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

export type ExhibitBlock =
  | { type: "ExhibitionHeader"; title: string; note: string }
  | { type: "ArtifactGrid"; artifactIds: string[] }
  | { type: "VoiceSpotlight"; artifactId: string; quote?: string }
  | {
      type: "MilestoneRow";
      items: Array<{ url: string; title: string; domain: string; platform?: string }>;
    };

export interface ExhibitResponse {
  source: "openui" | "fallback";
  blocks: ExhibitBlock[];
}

const BANNED_WORDS = [
  "tapestry",
  "curated journey",
  "unleash",
  "elevate",
  "seamless",
  "breakthroughs",
  "dive into",
];

const SYSTEM_PROMPT = `You arrange a quiet personal exhibition from the user's artifacts.
Return ONLY valid JSON matching:
{
  "blocks": [
    { "type": "ExhibitionHeader", "title": "Short editorial title", "note": "One calm sentence from a human curator." },
    { "type": "VoiceSpotlight", "artifactId": "<existing id>", "quote": "<optional short line>" },
    { "type": "ArtifactGrid", "artifactIds": ["<existing id>", ...] },
    { "type": "MilestoneRow", "items": [{ "url": "...", "title": "...", "domain": "...", "platform": "..." }] }
  ]
}
Rules:
- Use ONLY these 4 component types: ExhibitionHeader, ArtifactGrid, VoiceSpotlight, MilestoneRow.
- Never invent artifact IDs or URLs; only use IDs and links present in the supplied artifacts.
- Write like a quiet, honest person.
- Strictly forbid exclamation marks (!) and these words/phrases: tapestry, curated journey, unleash, elevate, seamless, breakthroughs, dive into.
- Keep copy concise and calm.`;

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function sanitizeCopy(text: string): string {
  let clean = text.replace(/!/g, ".");
  for (const word of BANNED_WORDS) {
    clean = clean.replace(new RegExp(word, "gi"), "");
  }
  return clean.replace(/\s{2,}/g, " ").trim();
}

export function buildFallbackExhibit(prompt: string, items: CompactExhibitArtifact[]): ExhibitBlock[] {
  const q = prompt.trim().toLowerCase();

  let matched = items;
  let title = "Selected studies";
  let note = "A quiet arrangement drawn from recent work and voice notes.";

  if (q.includes("system") || q.includes("code") || q.includes("build")) {
    title = "Systems and code";
    note = "Interfaces, prototypes, and working notes kept close to when they ran.";
    const filtered = items.filter((i) =>
      [i.title, i.era, i.thought, ...i.tags].join(" ").toLowerCase().match(/code|web|ui|os|system|react|build|moodboard/),
    );
    if (filtered.length > 0) matched = filtered;
  } else if (q.includes("visual") || q.includes("sketch") || q.includes("image") || q.includes("paint")) {
    title = "Visual studies and sketches";
    note = "Frames, paint, and unfinished optical experiments.";
    const filtered = items.filter((i) =>
      [i.title, i.era, i.thought, ...i.tags].join(" ").toLowerCase().match(/image|video|paint|tarot|flower|static|visual|sketch/),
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
      [i.title, i.era, i.thought, ...i.tags].join(" ").toLowerCase().match(/night|2am|spark|sleep|wire|small hours/),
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
    title = prompt.trim().slice(0, 64);
    note = "Filtered directly from the public pieces on hand.";
  }

  const blocks: ExhibitBlock[] = [
    {
      type: "ExhibitionHeader",
      title: sanitizeCopy(title),
      note: sanitizeCopy(note),
    },
  ];

  const voiceCandidate = matched.find((i) => i.hasAudio) ?? items.find((i) => i.hasAudio);
  if (voiceCandidate) {
    blocks.push({
      type: "VoiceSpotlight",
      artifactId: voiceCandidate.id,
      quote: voiceCandidate.thought ? sanitizeCopy(voiceCandidate.thought) : undefined,
    });
  }

  if (matched.length > 0) {
    blocks.push({
      type: "ArtifactGrid",
      artifactIds: matched.map((m) => m.id),
    });
  }

  const allLinks = matched.flatMap((m) => m.links ?? []);
  if (allLinks.length > 0) {
    blocks.push({
      type: "MilestoneRow",
      items: allLinks.slice(0, 6),
    });
  }

  return blocks;
}

function validateBlocks(raw: unknown, items: CompactExhibitArtifact[]): ExhibitBlock[] | null {
  if (!raw || typeof raw !== "object") return null;
  const blocksRaw = (raw as { blocks?: unknown }).blocks;
  if (!Array.isArray(blocksRaw) || blocksRaw.length === 0) return null;

  const validIds = new Set(items.map((i) => i.id));
  const out: ExhibitBlock[] = [];

  for (const b of blocksRaw) {
    if (!b || typeof b !== "object") continue;
    const block = b as Record<string, unknown>;
    if (block.type === "ExhibitionHeader" && typeof block.title === "string") {
      out.push({
        type: "ExhibitionHeader",
        title: sanitizeCopy(block.title) || "Selected studies",
        note: typeof block.note === "string" ? sanitizeCopy(block.note) : "",
      });
    } else if (block.type === "ArtifactGrid" && Array.isArray(block.artifactIds)) {
      const ids = block.artifactIds.filter((id): id is string => typeof id === "string" && validIds.has(id));
      if (ids.length > 0) {
        out.push({ type: "ArtifactGrid", artifactIds: ids });
      }
    } else if (block.type === "VoiceSpotlight" && typeof block.artifactId === "string" && validIds.has(block.artifactId)) {
      out.push({
        type: "VoiceSpotlight",
        artifactId: block.artifactId,
        quote: typeof block.quote === "string" ? sanitizeCopy(block.quote) : undefined,
      });
    } else if (block.type === "MilestoneRow" && Array.isArray(block.items)) {
      const links = block.items
        .filter((l): l is { url: string; title: string; domain: string; platform?: string } => {
          return Boolean(l && typeof l === "object" && typeof (l as { url?: unknown }).url === "string");
        })
        .map((l) => ({
          url: l.url,
          title: sanitizeCopy(String(l.title || l.domain || l.url)),
          domain: String(l.domain || ""),
          platform: typeof l.platform === "string" ? l.platform : undefined,
        }));
      if (links.length > 0) {
        out.push({ type: "MilestoneRow", items: links });
      }
    }
  }

  return out.length > 0 ? out : null;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maybeReq = req as IncomingMessage & { body?: unknown };
  if (maybeReq.body && typeof maybeReq.body === "object") {
    return maybeReq.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

export async function runExhibitQuery(
  prompt: string,
  items: CompactExhibitArtifact[],
): Promise<ExhibitResponse> {
  const apiKey = process.env.OPENUI_API_KEY || process.env.OPENAI_API_KEY;
  const baseUrl = (process.env.OPENUI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENUI_MODEL || "gpt-4o-mini";

  if (!apiKey || items.length === 0) {
    return { source: "fallback", blocks: buildFallbackExhibit(prompt, items) };
  }

  try {
    const compactForModel = items.map((i) => ({
      id: i.id,
      title: i.title,
      tags: i.tags,
      era: i.era,
      thought: i.thought.slice(0, 200),
      hasAudio: i.hasAudio,
      links: i.links?.slice(0, 4),
    }));

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(7000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: JSON.stringify({ prompt: prompt || "All studies", artifacts: compactForModel }),
          },
        ],
      }),
    });

    if (!res.ok) {
      return { source: "fallback", blocks: buildFallbackExhibit(prompt, items) };
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      return { source: "fallback", blocks: buildFallbackExhibit(prompt, items) };
    }

    const parsed = JSON.parse(content) as unknown;
    const validated = validateBlocks(parsed, items);
    if (!validated) {
      return { source: "fallback", blocks: buildFallbackExhibit(prompt, items) };
    }
    return { source: "openui", blocks: validated };
  } catch {
    return { source: "fallback", blocks: buildFallbackExhibit(prompt, items) };
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = req.method === "POST" ? await readJsonBody(req) : {};
    const prompt = typeof body.prompt === "string" ? body.prompt : "";
    const items = Array.isArray(body.items) ? (body.items as CompactExhibitArtifact[]) : [];
    const result = await runExhibitQuery(prompt, items);
    sendJson(res, 200, result);
  } catch {
    sendJson(res, 200, {
      source: "fallback",
      blocks: buildFallbackExhibit("", []),
    });
  }
}
