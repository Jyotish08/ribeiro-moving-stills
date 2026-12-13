import { z } from "zod";
import type { Artwork, StoryBlock } from "@/data/artworks";

/**
 * Isolated OpenUI component registry for /exhibit.
 * Strictly registers ONLY 4 ARA-styled exhibition components.
 */
export const ExhibitComponentSchemas = {
  ExhibitionHeader: z.object({
    type: z.literal("ExhibitionHeader"),
    title: z.string(),
    note: z.string(),
  }),
  ArtifactGrid: z.object({
    type: z.literal("ArtifactGrid"),
    artifactIds: z.array(z.string()),
  }),
  VoiceSpotlight: z.object({
    type: z.literal("VoiceSpotlight"),
    artifactId: z.string(),
    quote: z.string().optional(),
  }),
  MilestoneRow: z.object({
    type: z.literal("MilestoneRow"),
    items: z.array(
      z.object({
        url: z.string(),
        title: z.string(),
        domain: z.string(),
        platform: z.string().optional(),
      }),
    ),
  }),
};

export const ExhibitBlockSchema = z.discriminatedUnion("type", [
  ExhibitComponentSchemas.ExhibitionHeader,
  ExhibitComponentSchemas.ArtifactGrid,
  ExhibitComponentSchemas.VoiceSpotlight,
  ExhibitComponentSchemas.MilestoneRow,
]);

export type RegisteredExhibitBlock = z.infer<typeof ExhibitBlockSchema>;

export interface CompactExhibitItem {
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

const BANNED_WORDS = [
  "tapestry",
  "curated journey",
  "unleash",
  "elevate",
  "seamless",
  "breakthroughs",
  "dive into",
];

export function sanitizeExhibitCopy(text: string): string {
  let clean = text.replace(/!/g, ".");
  for (const word of BANNED_WORDS) {
    clean = clean.replace(new RegExp(word, "gi"), "");
  }
  return clean.replace(/\s{2,}/g, " ").trim();
}

function extractLinksFromStory(blocks: StoryBlock[] | undefined, liveUrl?: string) {
  const links: Array<{ url: string; title: string; domain: string; platform?: string }> = [];
  for (const b of blocks ?? []) {
    if (b.type === "link-pill") {
      links.push({ url: b.url, title: b.title, domain: b.domain, platform: b.platform });
    }
  }
  if (liveUrl) {
    try {
      const domain = new URL(liveUrl).hostname.replace(/^www\./i, "");
      if (!links.some((l) => l.url === liveUrl)) {
        links.push({ url: liveUrl, title: domain, domain, platform: "web" });
      }
    } catch {
      /* ignore */
    }
  }
  return links;
}

export function toCompactExhibitItems(artworks: Artwork[]): CompactExhibitItem[] {
  return artworks
    .filter((a) => a.status !== "spark")
    .map((a) => ({
      id: a.id,
      title: a.title,
      tags: [a.medium, a.emotionTag, ...(a.tools ?? [])].filter(Boolean),
      era: a.eraLabel,
      thought: a.initialDriveNote,
      hasAudio: Boolean(a.audioUrl),
      mediaUrl: a.mediaPreview.kind === "image" ? a.mediaPreview.src : a.mediaPreview.poster,
      waveformPeaks: a.waveformPeaks,
      links: extractLinksFromStory(a.storyBlocks, a.liveUrl),
    }));
}

/** Deterministic client-side silent fallback returning structured blocks. */
export function buildClientFallbackExhibit(
  prompt: string,
  items: CompactExhibitItem[],
): RegisteredExhibitBlock[] {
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
    title = sanitizeExhibitCopy(prompt.trim().slice(0, 64)) || "Selected studies";
    note = "Filtered directly from the public pieces on hand.";
  }

  const blocks: RegisteredExhibitBlock[] = [
    { type: "ExhibitionHeader", title: sanitizeExhibitCopy(title), note: sanitizeExhibitCopy(note) },
  ];
  const voice = matched.find((i) => i.hasAudio) ?? items.find((i) => i.hasAudio);
  if (voice) {
    blocks.push({
      type: "VoiceSpotlight",
      artifactId: voice.id,
      quote: voice.thought ? sanitizeExhibitCopy(voice.thought) : undefined,
    });
  }
  if (matched.length > 0) {
    blocks.push({ type: "ArtifactGrid", artifactIds: matched.map((m) => m.id) });
  }
  const links = matched.flatMap((m) => m.links ?? []);
  if (links.length > 0) {
    blocks.push({ type: "MilestoneRow", items: links.slice(0, 6) });
  }
  return blocks;
}

/**
 * Deterministic valid OpenUI Lang fallback program matching src/lib/openui.spec.json.
 * Used when THESYS_API_KEY is absent, offline, or a streamed generation fails validation.
 */
export function buildDeterministicOpenUIProgram(
  prompt: string,
  items: CompactExhibitItem[],
): string {
  const blocks = buildClientFallbackExhibit(prompt, items);
  const childNames: string[] = [];
  const lines: string[] = [];

  for (const block of blocks) {
    if (block.type === "ExhibitionHeader") {
      childNames.push("header");
      lines.push(`header = ExhibitionHeader(${JSON.stringify(block.title)}, ${JSON.stringify(block.note)})`);
    } else if (block.type === "VoiceSpotlight") {
      childNames.push("voice");
      if (block.quote) {
        lines.push(`voice = VoiceSpotlight(${JSON.stringify(block.artifactId)}, ${JSON.stringify(block.quote)})`);
      } else {
        lines.push(`voice = VoiceSpotlight(${JSON.stringify(block.artifactId)})`);
      }
    } else if (block.type === "ArtifactGrid") {
      childNames.push("grid");
      lines.push(`grid = ArtifactGrid(${JSON.stringify(block.artifactIds)})`);
    } else if (block.type === "MilestoneRow" && block.items.length > 0) {
      const itemRefs: string[] = [];
      block.items.forEach((it, idx) => {
        const refName = `milestone${idx + 1}`;
        itemRefs.push(refName);
        if (it.platform) {
          lines.push(
            `${refName} = MilestoneItem(${JSON.stringify(it.url)}, ${JSON.stringify(it.title)}, ${JSON.stringify(it.domain)}, ${JSON.stringify(it.platform)})`,
          );
        } else {
          lines.push(
            `${refName} = MilestoneItem(${JSON.stringify(it.url)}, ${JSON.stringify(it.title)}, ${JSON.stringify(it.domain)})`,
          );
        }
      });
      childNames.push("milestones");
      lines.push(`milestones = MilestoneRow([${itemRefs.join(", ")}])`);
    }
  }

  return [`root = Exhibition([${childNames.join(", ")}])`, ...lines].join("\n");
}
