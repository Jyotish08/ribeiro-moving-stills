import prismaticPortrait from "@/assets/prismatic-portrait.jpg";
import fluidArt from "@/assets/fluid-art.jpg";
import tarotCards from "@/assets/tarot-cards.jpg";
import digitalWaves from "@/assets/digital-waves.jpg";
import abstractPaint from "@/assets/abstract-paint.jpg";

/** The four first-class mediums in the portfolio. */
export type Medium = "ai-image" | "ai-video" | "traditional-digital" | "web-ui";

export const MEDIUM_LABELS: Record<Medium, string> = {
  "ai-image": "AI Image",
  "ai-video": "AI Video",
  "traditional-digital": "Traditional / Digital",
  "web-ui": "Web / UI",
};

/** Ids of interactive previews that render live in the browser. */
export type InteractivePreviewId = "moodboard-os";

/** What a visitor sees for the piece — an image, a looping clip, or a live UI. */
export type MediaPreview =
  | { kind: "image"; src: string; alt: string }
  | { kind: "video"; src: string; poster: string; alt: string }
  | { kind: "interactive-ui"; component: InteractivePreviewId; poster: string; alt: string };

/** Facts about the voice memo recorded at the moment the piece was made. */
export interface AudioMeta {
  /** Expected length, shown before the file loads. */
  durationSeconds: number;
  /** ISO timestamp of when the memo was recorded. */
  recordedAt: string;
  /** Where/how it was captured, e.g. "Phone, in bed". */
  recordedOn?: string;
  /** Why there is no memo, shown when audioUrl is null. */
  missingReason?: string;
}

/** Notes added later — kept separate from the raw, in-the-moment memo. */
export interface RetrospectiveNote {
  writtenAt: string;
  note: string;
}

/** A later voice note replying to the original memo. Append-only: never replaces it. */
export interface RevisitMemo {
  id: string;
  audioUrl: string;
  durationSec: number;
  /** ISO timestamp of when the revisit note was recorded. */
  recordedAt: string;
  /** e.g. "Listening back — 24 Nov 2026". */
  label?: string;
  /** Optional written reflection beside the voice take. */
  note?: string;
  /** Downsampled 60-point amplitude envelope for waveform playback. */
  waveformPeaks?: number[];
}

/** How the piece was made. All fields optional. */
export interface AiRecipe {
  /** Model / medium tools. */
  model?: string;
  /** Prompt / key settings. */
  prompt?: string;
  /** Workflow notes. */
  tools?: string;
  /** Optional freeform process note. */
  notes?: string;
}

/** A spatial voice note pinned to a coordinate on an artwork's image or screenshot. */
export interface VoicePin {
  id: string;
  xPct: number;
  yPct: number;
  audioUrl: string;
  durationSec: number;
  label?: string;
}

export interface StoryMediaItem {
  id: string;
  src: string;
  alt?: string;
  caption?: string;
  portalUrl?: string;
}

export type StoryBlock =
  | { id: string; type: "prose"; text: string }
  | { id: string; type: "media-stack"; items: StoryMediaItem[] }
  | { id: string; type: "media-strip"; items: StoryMediaItem[] }
  | {
      id: string;
      type: "link-pill";
      url: string;
      title: string;
      domain: string;
      platform?: "youtube" | "github" | "instagram" | "linkedin" | "x" | "web";
    }
  | {
      id: string;
      type: "audio";
      audioUrl: string;
      durationSec: number;
      waveformPeaks?: number[];
      label?: string;
    };

export interface Artwork {
  id: string;
  /** Older entries without a status are finished pieces. */
  status?: "piece" | "spark";
  parentId?: string;
  /** Why this direction grew from its parent. */
  branchNote?: string;
  title: string;
  /** ISO date (YYYY-MM-DD). */
  dateCreated: string;
  /** The personal "chapter" the piece belongs to. */
  eraLabel: string;
  medium: Medium;
  /** Optional domain classification for studio filtering. */
  domain?: string;
  /** Explicit false when piece has no visual cover and renders as a typographic card. */
  hasVisualCover?: boolean;
  /** One word for how it felt to make. */
  emotionTag: string;
  /** Short raw quote/context from the moment of making. */
  initialDriveNote: string;
  /** Voice memo file, or null when none exists. */
  audioUrl: string | null;
  audioMeta: AudioMeta;
  /** Downsampled 60-point amplitude peaks saved with browser voice recordings. */
  waveformPeaks?: number[];
  mediaPreview: MediaPreview;
  /** Tools/process, e.g. prompts, apps, paints. */
  tools?: string[];
  retrospectiveNotes?: RetrospectiveNote[];
  /** Later voice notes, oldest first. Kept apart from the original memo. */
  revisitMemos?: RevisitMemo[];
  /** Live site to embed, used when medium === "web-ui". */
  liveUrl?: string;
  aiRecipe?: AiRecipe;
  /** ISO date string; if in the future, the original voice memo is time-locked. */
  sealedUntil?: string;
  /** ISO timestamp/date of when the piece was last surfaced or snoozed. */
  lastResurfacedAt?: string;
  /** Spaced-repetition interval step (0 = 7d, 1 = 30d, 2 = 90d, 3 = 365d). */
  resurfaceStep?: number;
  /** Spatial voice notes pinned directly onto the artwork media. */
  voicePins?: VoicePin[];
  /** When true, opens in Blind Reveal mode by default. */
  blindRevealDefault?: boolean;
  /** Editorial Story Mode blocks paired with this piece. */
  storyBlocks?: StoryBlock[];
  /** Optional link to a Memory Context slug (non-breaking). */
  contextSlug?: string;
}

export const artworks: Artwork[] = [
  {
    id: "static-bloom",
    title: "Static Bloom",
    dateCreated: "2025-03-14",
    eraLabel: "Late Night Spark",
    medium: "ai-image",
    emotionTag: "Wired",
    initialDriveNote:
      "2am, can't sleep. What would a flower look like if it was made of TV static — the fuzzy channel between stations?",
    audioUrl: "/audio/static-bloom.mp3",
    audioMeta: {
      durationSeconds: 33,
      recordedAt: "2025-03-14T02:07:00",
      recordedOn: "Phone, in bed",
    },
    mediaPreview: {
      kind: "image",
      src: prismaticPortrait,
      alt: "Prismatic portrait dissolving into static-like light",
    },
    tools: ["Image model", "Prompt v3 of 12", "Light colour grade"],
    aiRecipe: {
      model: "Diffusion image model, v3 of 12 prompts",
      prompt: "macro photo of a flower made of analogue TV static, between channels, chromatic fringing, 2am blue light --ar 3:4 --stylize 650",
      tools: "Picked generation 3, light colour grade, no in-painting.",
    },
    retrospectiveNotes: [
      {
        writtenAt: "2025-10-02",
        note: "The third generation still feels like the one. I tried recreating it in daylight and never got the same strangeness.",
      },
    ],
  },
  {
    id: "tidal-memory",
    parentId: "static-bloom",
    branchNote: "What if that restless still image could soften into movement?",
    title: "Tidal Memory",
    dateCreated: "2025-06-02",
    eraLabel: "Summer Break Drift",
    medium: "ai-video",
    emotionTag: "Nostalgic",
    initialDriveNote:
      "First week of summer. Took last year's fluid painting and asked it to move like water pulling back from the shore.",
    audioUrl: "/audio/tidal-memory.mp3",
    audioMeta: {
      durationSeconds: 26,
      recordedAt: "2025-06-02T17:40:00",
      recordedOn: "Laptop mic, balcony",
    },
    mediaPreview: {
      kind: "video",
      src: "/video/tidal-memory.mp4",
      poster: fluidArt,
      alt: "Looping clip of turquoise and magenta paint drifting like a tide",
    },
    tools: ["Image-to-video model", "6s loop", "Source: own 2024 fluid painting"],
    aiRecipe: {
      model: "Image-to-video model, 6s loop",
      prompt: "paint pulling back like a tide from the shore, slow, continuous loop, motion strength 4",
      tools: "Source frame is my own 2024 fluid painting. Trimmed and cross-faded the loop by hand.",
    },
  },
  {
    id: "arcana-small-hours",
    title: "Arcana of Small Hours",
    dateCreated: "2024-11-20",
    eraLabel: "Exam Week",
    medium: "traditional-digital",
    emotionTag: "Anxious",
    initialDriveNote:
      "Should be studying. Painting tiny tarot cards instead — the only thing keeping me calm right now.",
    audioUrl: "/audio/arcana-small-hours.mp3",
    audioMeta: {
      durationSeconds: 17,
      recordedAt: "2024-11-20T23:15:00",
      recordedOn: "Phone, desk lamp on",
    },
    mediaPreview: {
      kind: "image",
      src: tarotCards,
      alt: "Art Nouveau tarot cards with botanical borders",
    },
    tools: ["Gouache", "Scanned at 600dpi", "Digital clean-up"],
    retrospectiveNotes: [
      {
        writtenAt: "2025-01-08",
        note: "Passed everything. Funny that the cards are what I remember from that week, not the exams.",
      },
    ],
  },
  {
    id: "moodboard-os",
    parentId: "static-bloom",
    branchNote: "Turn the late-night colour experiments into a place to collect new sparks.",
    title: "Moodboard OS",
    dateCreated: "2025-09-10",
    eraLabel: "First Semester Build",
    medium: "web-ui",
    emotionTag: "Hyped",
    initialDriveNote:
      "Finally built it — a moodboard that feels like a tiny operating system. The toggles actually work.",
    audioUrl: "/audio/moodboard-os.mp3",
    audioMeta: {
      durationSeconds: 21,
      recordedAt: "2025-09-10T21:52:00",
      recordedOn: "Laptop mic, studio room",
    },
    mediaPreview: {
      kind: "interactive-ui",
      component: "moodboard-os",
      poster: digitalWaves,
      alt: "Interactive moodboard interface with palette and filter toggles",
    },
    tools: ["Figma", "React", "Tailwind"],
  },
  {
    id: "chromatic-burst",
    title: "Chromatic Burst",
    dateCreated: "2024-07-28",
    eraLabel: "Quiet Rebuild",
    medium: "traditional-digital",
    emotionTag: "Raw",
    initialDriveNote:
      "Didn't want to think. Just wanted colour everywhere and my hands moving.",
    audioUrl: null,
    audioMeta: {
      durationSeconds: 0,
      recordedAt: "2024-07-28T15:00:00",
      missingReason: "No memo was recorded — the phone was out of storage that day.",
    },
    mediaPreview: {
      kind: "image",
      src: abstractPaint,
      alt: "Abstract canvas with vivid, layered brushstrokes",
    },
    tools: ["Acrylic on canvas", "Photographed and colour-corrected"],
    retrospectiveNotes: [
      {
        writtenAt: "2025-02-14",
        note: "I wish I had recorded something. This is the one piece where I only have hindsight.",
      },
    ],
  },
];

/** Newest first — the order used across the portfolio. */
export const artworksByDate = [...artworks].sort((a, b) =>
  b.dateCreated.localeCompare(a.dateCreated),
);

export function getArtworkById(id: string | undefined): Artwork | undefined {
  return artworks.find((a) => a.id === id);
}

/** A still image for any medium (used for thumbnails and hover previews). */
export function getCoverImage(artwork: Artwork): string {
  const p = artwork.mediaPreview;
  return p.kind === "image" ? p.src : p.poster;
}

export function formatArtworkDate(iso: string, style: "short" | "long" = "short"): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: "numeric",
  });
}

export function formatRecordedTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
