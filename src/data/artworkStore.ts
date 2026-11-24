import { useSyncExternalStore } from "react";
import digitalCat from "@/assets/digital-cat.jpg";
import neonPortrait from "@/assets/neon-portrait.jpg";
import watercolorFlora from "@/assets/watercolor-flora.jpg";
import synthwavePalm from "@/assets/synthwave-palm.jpg";
import holographicBust from "@/assets/holographic-bust.jpg";
import forestDeer from "@/assets/forest-deer.jpg";
import { artworks as seedArtworks, type Artwork, type AudioMeta } from "./artworks";

/**
 * Browser-only persistence for creator input (Stage 2).
 * Seed pieces stay in artworks.ts; this layer adds the creator's own entries
 * and voice memos recorded in the browser, saved to localStorage.
 */

export const STORAGE_KEY = "voice-time-capsule:v1";

/** Built-in covers for entries without an uploaded file. Stored by id so bundle hashes can change safely. */
export const PRESET_COVERS = {
  "digital-cat": { src: digitalCat, label: "Digital cat" },
  "neon-portrait": { src: neonPortrait, label: "Neon portrait" },
  "watercolor-flora": { src: watercolorFlora, label: "Watercolour flora" },
  "synthwave-palm": { src: synthwavePalm, label: "Synthwave palm" },
  "holographic-bust": { src: holographicBust, label: "Holographic bust" },
  "forest-deer": { src: forestDeer, label: "Forest deer" },
} as const;
export type PresetCoverId = keyof typeof PRESET_COVERS;

const PRESET_PREFIX = "preset:";
export const presetRef = (id: PresetCoverId) => `${PRESET_PREFIX}${id}`;

function resolveSrc(src: string): string {
  if (!src.startsWith(PRESET_PREFIX)) return src;
  const id = src.slice(PRESET_PREFIX.length) as PresetCoverId;
  return PRESET_COVERS[id]?.src ?? src;
}

export interface VoiceMemo {
  audioUrl: string;
  audioMeta: AudioMeta;
}

export interface StoredState {
  /** Creator-added pieces, newest first. */
  entries: Artwork[];
  /** Memos recorded in the browser, keyed by artwork id. */
  memos: Record<string, VoiceMemo>;
}

export const EMPTY_STATE: StoredState = { entries: [], memos: {} };

/** Pure merge: creator entries before seed pieces, browser memos applied, newest first. */
export function mergeArtworks(seed: Artwork[], state: StoredState): Artwork[] {
  const withMemo = (a: Artwork): Artwork => {
    const memo = state.memos[a.id];
    const p = a.mediaPreview;
    const mediaPreview =
      p.kind === "image"
        ? { ...p, src: resolveSrc(p.src) }
        : { ...p, poster: resolveSrc(p.poster) };
    return memo ? { ...a, mediaPreview, audioUrl: memo.audioUrl, audioMeta: memo.audioMeta } : { ...a, mediaPreview };
  };
  const all = [...state.entries, ...seed].map(withMemo);
  // Stable sort keeps newer-added creator entries ahead of anything on the same day.
  return all.sort((a, b) => b.dateCreated.localeCompare(a.dateCreated));
}

export function hasLocalChanges(state: StoredState): boolean {
  return state.entries.length > 0 || Object.keys(state.memos).length > 0;
}

export function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "untitled";
}

/** Local calendar date as YYYY-MM-DD. */
export function todayISODate(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// ---------- localStorage-backed store ----------

export class StorageFullError extends Error {
  constructor() {
    super("There isn't enough storage left in this browser. Try a smaller file, a shorter memo, or reset the demo data.");
    this.name = "StorageFullError";
  }
}

function read(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return { entries: parsed.entries ?? [], memos: parsed.memos ?? {} };
  } catch {
    return EMPTY_STATE;
  }
}

let state: StoredState = typeof window === "undefined" ? EMPTY_STATE : read();
let merged = mergeArtworks(seedArtworks, state);
const listeners = new Set<() => void>();

function commit(next: StoredState) {
  try {
    if (hasLocalChanges(next)) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    throw new StorageFullError();
  }
  state = next;
  merged = mergeArtworks(seedArtworks, state);
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = read();
    merged = mergeArtworks(seedArtworks, state);
    listeners.forEach((l) => l());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type NewArtworkInput = Omit<Artwork, "id" | "dateCreated"> & { dateCreated?: string };

export function addArtwork(input: NewArtworkInput): Artwork {
  const base = slugify(input.title);
  const taken = new Set(merged.map((a) => a.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  const artwork: Artwork = { ...input, id, dateCreated: input.dateCreated ?? todayISODate() };
  commit({ ...state, entries: [artwork, ...state.entries] });
  return artwork;
}

export function attachVoiceMemo(artworkId: string, memo: VoiceMemo) {
  commit({ ...state, memos: { ...state.memos, [artworkId]: memo } });
}

export function resetDemoData() {
  commit(EMPTY_STATE);
}

// ---------- hooks used by pages ----------

/** Every piece (seed + creator entries), newest first. */
export function useArtworks(): Artwork[] {
  return useSyncExternalStore(subscribe, () => merged);
}

export function useArtwork(id: string | undefined): Artwork | undefined {
  const all = useArtworks();
  return all.find((a) => a.id === id);
}

export function useHasLocalChanges(): boolean {
  return useSyncExternalStore(subscribe, () => hasLocalChanges(state));
}
