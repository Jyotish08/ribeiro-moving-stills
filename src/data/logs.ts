import prismaticPortrait from "@/assets/prismatic-portrait.jpg";
import fluidArt from "@/assets/fluid-art.jpg";
import digitalWaves from "@/assets/digital-waves.jpg";
import tarotCards from "@/assets/tarot-cards.jpg";

export type ViewportPreset = "desktop" | "laptop" | "tablet" | "mobile" | "custom";

export const VIEWPORT_PRESETS: Record<
  Exclude<ViewportPreset, "custom">,
  { label: string; width: number; height: number }
> = {
  desktop: { label: "Desktop (1280×800)", width: 1280, height: 800 },
  laptop: { label: "Laptop (1024×640)", width: 1024, height: 640 },
  tablet: { label: "Tablet (768×1024)", width: 768, height: 1024 },
  mobile: { label: "Mobile (390×844)", width: 390, height: 844 },
};

export interface ImageMediaItem {
  id: string;
  kind: "image";
  src: string;
  alt?: string;
  caption?: string;
  fit?: "cover" | "contain";
}

export interface VideoMediaItem {
  id: string;
  kind: "video";
  src: string;
  poster?: string;
  alt?: string;
  caption?: string;
  autoplayLoop?: boolean;
}

export interface SiteMediaItem {
  id: string;
  kind: "site";
  url: string;
  title?: string;
  caption?: string;
  viewportPreset: ViewportPreset;
  customWidth?: number;
  customHeight?: number;
  showFrame?: boolean;
}

export type MediaItem = ImageMediaItem | VideoMediaItem | SiteMediaItem;

export type MediaGroupLayout = "rail" | "stack";

export interface ProseBlock {
  id: string;
  type: "prose";
  content: string;
}

export interface MediaGroupBlock {
  id: string;
  type: "media-group";
  layout: MediaGroupLayout;
  items: MediaItem[];
}

export type LogBlock = ProseBlock | MediaGroupBlock;

export interface LogEntry {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  date: string; // YYYY-MM-DD
  blocks: LogBlock[];
  updatedAt: string;
}

export function resolveViewportDimensions(item: SiteMediaItem): { width: number; height: number } {
  if (item.viewportPreset === "custom") {
    return {
      width: Math.max(240, Math.min(2560, item.customWidth || 1024)),
      height: Math.max(200, Math.min(2560, item.customHeight || 640)),
    };
  }
  const preset = VIEWPORT_PRESETS[item.viewportPreset];
  return { width: preset.width, height: preset.height };
}

export const seedLogs: LogEntry[] = [
  {
    id: "log-spatial-interfaces",
    slug: "spatial-interfaces-and-living-stills",
    title: "Spatial Interfaces & Living Stills",
    subtitle: "Notes on building quiet, tactile surfaces for mixed media.",
    date: "2026-11-18",
    updatedAt: "2026-11-18T10:00:00.000Z",
    blocks: [
      {
        id: "b-prose-1",
        type: "prose",
        content:
          "## Field Notes on Quiet Surfaces\n\nMost documentation tools force visual work into narrow text columns or noisy dashboards. This space strips away chrome so text stays at a readable 520px measure while media can breathe.\n\nWhen embedding live prototypes alongside motion studies and stills, the interface should step back. For reference on typographic restraint, see [Baptiste Briel](https://baptistebriel.com) or inspect the interactive study below—use the floating pill to switch between **Interact** (pointer inside the frame) and **Drag** (sliding the horizontal rail).",
      },
      {
        id: "b-media-rail-1",
        type: "media-group",
        layout: "rail",
        items: [
          {
            id: "m-site-1",
            kind: "site",
            url: "https://example.com",
            title: "Example Domain — Live Viewport Study",
            caption: "01 — Live embedded viewport (Laptop 1024×640). Toggle Interact / Drag in the top-right.",
            viewportPreset: "laptop",
            showFrame: true,
          },
          {
            id: "m-img-1",
            kind: "image",
            src: prismaticPortrait,
            alt: "Prismatic portrait dissolving into static-like light",
            caption: "02 — Static Bloom, diffusion study v3. Click to expand.",
            fit: "cover",
          },
          {
            id: "m-vid-1",
            kind: "video",
            src: "/video/tidal-memory.mp4",
            poster: fluidArt,
            alt: "Looping clip of turquoise and magenta paint drifting like a tide",
            caption: "03 — Tidal Memory, 6s continuous loop with interactive scrubbing.",
            autoplayLoop: true,
          },
          {
            id: "m-img-2",
            kind: "image",
            src: digitalWaves,
            alt: "Digital waves texture study",
            caption: "04 — Wave interference study, late-night render.",
            fit: "cover",
          },
        ],
      },
      {
        id: "b-prose-2",
        type: "prose",
        content:
          "### Vertical Stack vs. Horizontal Rail\n\nHorizontal rails work well for comparing sequences side-by-side without losing narrative momentum. When a piece needs deeper inspection at full editorial width, switching the group to **Vertical Stack** places each frame in a 960px column.",
      },
      {
        id: "b-media-stack-1",
        type: "media-group",
        layout: "stack",
        items: [
          {
            id: "m-img-3",
            kind: "image",
            src: tarotCards,
            alt: "Art Nouveau tarot cards with botanical borders",
            caption: "Arcana of Small Hours — 600dpi gouache scan in vertical stack framing.",
            fit: "cover",
          },
          {
            id: "m-site-2",
            kind: "site",
            url: "https://example.com",
            title: "Mobile Viewport Frame",
            caption: "Mobile (390×844) live embed scaled inside the stack container.",
            viewportPreset: "mobile",
            showFrame: true,
          },
        ],
      },
    ],
  },
];
