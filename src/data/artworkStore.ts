import { useSyncExternalStore } from "react";
import digitalCat from "@/assets/digital-cat.jpg";
import neonPortrait from "@/assets/neon-portrait.jpg";
import watercolorFlora from "@/assets/watercolor-flora.jpg";
import synthwavePalm from "@/assets/synthwave-palm.jpg";
import holographicBust from "@/assets/holographic-bust.jpg";
import forestDeer from "@/assets/forest-deer.jpg";
import { artworks as seedArtworks, formatArtworkDate, type Artwork, type AudioMeta, type RevisitMemo, type VoicePin } from "./artworks";
import { nextResurfaceStep } from "./resurface";
import { idbDelete, idbGet, idbSet, requestPersistentStorage } from "@/lib/db";

/**
 * Browser-only persistence for creator input.
 * Seed pieces stay in artworks.ts; this layer adds the creator's own entries,
 * original memos recorded later, and append-only revisit notes — saved to IndexedDB.
 */

/** Old localStorage key (Stage 2). Migrated into IndexedDB on first load. */
export const STORAGE_KEY = "voice-time-capsule:v1";
const IDB_STATE_KEY = "state";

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
  sealedUntil?: string;
}

export interface ResurfaceState {
  lastResurfacedAt: string;
  resurfaceStep: number;
}

export interface StoredState {
  /** Creator-added pieces, newest first. */
  entries: Artwork[];
  /** Original memos recorded in the browser after the piece was added, keyed by artwork id. */
  memos: Record<string, VoiceMemo>;
  /** Revisit notes recorded in the browser, keyed by artwork id. Append-only. */
  revisits: Record<string, RevisitMemo[]>;
  /** Spaced-repetition resurface/snooze state, keyed by artwork id. */
  resurfaces?: Record<string, ResurfaceState>;
  /** Spatial voice pins recorded on artwork media, keyed by artwork id. */
  pins?: Record<string, VoicePin[]>;
}

export const EMPTY_STATE: StoredState = { entries: [], memos: {}, revisits: {} };

/** Fill in missing fields from older saves (Stage 2 had no `revisits`). */
export function normalizeState(raw: Partial<StoredState> | null | undefined): StoredState {
  if (!raw || typeof raw !== "object") return EMPTY_STATE;
  const base: StoredState = {
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    memos: raw.memos && typeof raw.memos === "object" ? raw.memos : {},
    revisits: raw.revisits && typeof raw.revisits === "object" ? raw.revisits : {},
  };
  if (raw.resurfaces && typeof raw.resurfaces === "object" && Object.keys(raw.resurfaces).length > 0) {
    base.resurfaces = raw.resurfaces;
  }
  if (raw.pins && typeof raw.pins === "object" && Object.keys(raw.pins).length > 0) {
    base.pins = raw.pins;
  }
  return base;
}

const byRecordedAt = (a: RevisitMemo, b: RevisitMemo) => a.recordedAt.localeCompare(b.recordedAt);

function unionRevisits(a: RevisitMemo[] = [], b: RevisitMemo[] = []): RevisitMemo[] {
  const seen = new Set(a.map((r) => r.id));
  return [...a, ...b.filter((r) => !seen.has(r.id))].sort(byRecordedAt);
}

/** Pure merge: creator entries before seed pieces, browser memos + revisits applied, newest first. */
export function mergeArtworks(seed: Artwork[], state: StoredState): Artwork[] {
  const apply = (a: Artwork): Artwork => {
    const memo = state.memos[a.id];
    const resurface = state.resurfaces?.[a.id];
    const p = a.mediaPreview;
    const mediaPreview =
      p.kind === "image" ? { ...p, src: resolveSrc(p.src) } : { ...p, poster: resolveSrc(p.poster) };
    const revisitMemos = unionRevisits(a.revisitMemos, state.revisits[a.id]);
    const storedPins = state.pins?.[a.id];
    const voicePins = storedPins?.length
      ? [...(a.voicePins ?? []), ...storedPins.filter((p) => !(a.voicePins ?? []).some((ap) => ap.id === p.id))]
      : a.voicePins;
    return {
      ...a,
      mediaPreview,
      ...(memo
        ? {
            audioUrl: memo.audioUrl,
            audioMeta: memo.audioMeta,
            ...(memo.sealedUntil ? { sealedUntil: memo.sealedUntil } : {}),
          }
        : {}),
      ...(revisitMemos.length ? { revisitMemos } : {}),
      ...(resurface
        ? { lastResurfacedAt: resurface.lastResurfacedAt, resurfaceStep: resurface.resurfaceStep }
        : {}),
      ...(voicePins?.length ? { voicePins } : {}),
    };
  };
  const all = [...state.entries, ...seed].map(apply);
  // Stable sort keeps newer-added creator entries ahead of anything on the same day.
  return all.sort((a, b) => b.dateCreated.localeCompare(a.dateCreated));
}

export function hasLocalChanges(state: StoredState): boolean {
  return (
    state.entries.length > 0 ||
    Object.keys(state.memos).length > 0 ||
    Object.values(state.revisits).some((r) => r.length > 0) ||
    Object.keys(state.resurfaces ?? {}).length > 0 ||
    Object.values(state.pins ?? {}).some((p) => p.length > 0)
  );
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

// ---------- pure rules for memos ----------

export class OriginalMemoLockedError extends Error {
  constructor() {
    super("This piece already has its original memo. Record a revisit note instead — the original is never replaced.");
    this.name = "OriginalMemoLockedError";
  }
}

/** Attach the original memo to a piece that has none. Throws if one already exists. */
export function withOriginalMemo(state: StoredState, artwork: Artwork, memo: VoiceMemo): StoredState {
  if (artwork.audioUrl) throw new OriginalMemoLockedError();
  return { ...state, memos: { ...state.memos, [artwork.id]: memo } };
}

/** Append a revisit note; earlier notes are never touched. */
export function withRevisitMemo(state: StoredState, artworkId: string, revisit: RevisitMemo): StoredState {
  const existing = state.revisits[artworkId] ?? [];
  return { ...state, revisits: { ...state.revisits, [artworkId]: [...existing, revisit] } };
}

export function revisitLabel(recordedAt: string): string {
  return `Listening back — ${formatArtworkDate(recordedAt)}`;
}

/**
 * Combine what is already in IndexedDB with an old localStorage save.
 * Nothing already stored is overwritten; legacy items are only added.
 */
export function migrateLegacy(stored: StoredState | null, legacy: StoredState | null): StoredState {
  if (!legacy) return stored ?? EMPTY_STATE;
  if (!stored) return legacy;
  return mergeImported(stored, legacy).state;
}

// ---------- export / import archive ----------

export const ARCHIVE_APP = "voice-time-capsule";
export const ARCHIVE_VERSION = 1;

export interface Archive {
  app: typeof ARCHIVE_APP;
  version: number;
  exportedAt: string;
  data: StoredState;
}

export class ArchiveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArchiveError";
  }
}

export function buildArchive(state: StoredState, now = new Date()): Archive {
  return { app: ARCHIVE_APP, version: ARCHIVE_VERSION, exportedAt: now.toISOString(), data: state };
}

export function parseArchive(text: string): StoredState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ArchiveError("This file isn't a valid archive (it couldn't be read as JSON).");
  }
  const a = parsed as Partial<Archive>;
  if (!a || a.app !== ARCHIVE_APP || typeof a.data !== "object") {
    throw new ArchiveError("This file isn't a Voice Time Capsule archive.");
  }
  if (typeof a.version !== "number" || a.version > ARCHIVE_VERSION) {
    throw new ArchiveError("This archive was made by a newer version of the site.");
  }
  const data = normalizeState(a.data);
  const valid = data.entries.every(
    (e) => e && typeof e.id === "string" && typeof e.title === "string" && typeof e.dateCreated === "string" && e.mediaPreview,
  );
  if (!valid) throw new ArchiveError("Some pieces in this archive are incomplete, so nothing was imported.");
  return data;
}

export interface ImportSummary {
  entries: number;
  memos: number;
  revisits: number;
}

/**
 * Add everything from `incoming` that isn't already here.
 * Existing pieces, original memos and revisit notes are never overwritten.
 */
export function mergeImported(current: StoredState, incoming: StoredState): { state: StoredState; added: ImportSummary } {
  const entryIds = new Set(current.entries.map((e) => e.id));
  const newEntries = incoming.entries.filter((e) => !entryIds.has(e.id));

  const newMemoIds = Object.keys(incoming.memos).filter((id) => !current.memos[id]);
  const memos = { ...current.memos };
  newMemoIds.forEach((id) => (memos[id] = incoming.memos[id]));

  let revisitCount = 0;
  const revisits = { ...current.revisits };
  for (const [id, list] of Object.entries(incoming.revisits)) {
    const before = revisits[id]?.length ?? 0;
    revisits[id] = unionRevisits(revisits[id], list);
    revisitCount += revisits[id].length - before;
  }

  const resurfaces =
    current.resurfaces || incoming.resurfaces
      ? { ...(incoming.resurfaces ?? {}), ...(current.resurfaces ?? {}) }
      : undefined;

  return {
    state: {
      entries: [...newEntries, ...current.entries],
      memos,
      revisits,
      ...(resurfaces && Object.keys(resurfaces).length > 0 ? { resurfaces } : {}),
    },
    added: { entries: newEntries.length, memos: newMemoIds.length, revisits: revisitCount },
  };
}

// ---------- IndexedDB-backed store ----------

export class StorageFullError extends Error {
  constructor() {
    super("There isn't enough storage left in this browser. Try a smaller file or a shorter memo, or export an archive and reset the demo data.");
    this.name = "StorageFullError";
  }
}

const isBrowser = typeof window !== "undefined";
let state: StoredState = EMPTY_STATE;
let merged = mergeArtworks(seedArtworks, state);
let ready = !isBrowser;
/** Falls back to localStorage only when IndexedDB can't be opened (e.g. some private modes). */
let backend: "idb" | "local" = "idb";
const listeners = new Set<() => void>();
const channel = isBrowser && "BroadcastChannel" in window ? new BroadcastChannel(ARCHIVE_APP) : null;

function notify() {
  listeners.forEach((l) => l());
}

function setState(next: StoredState) {
  state = next;
  merged = mergeArtworks(seedArtworks, state);
  notify();
}

function readLegacy(): StoredState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

async function readStored(): Promise<StoredState | null> {
  const stored = await idbGet<StoredState>(IDB_STATE_KEY);
  return stored ? normalizeState(stored) : null;
}

async function hydrate() {
  const legacy = readLegacy();
  let next: StoredState;
  try {
    const stored = await readStored();
    next = migrateLegacy(stored, legacy);
    if (legacy) {
      await idbSet(IDB_STATE_KEY, next);
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    backend = "local";
    next = legacy ?? EMPTY_STATE;
  }
  ready = true;
  setState(next);
}

const hydrated: Promise<void> = isBrowser ? hydrate() : Promise.resolve();

channel?.addEventListener("message", async () => {
  if (backend !== "idb") return;
  try {
    setState((await readStored()) ?? EMPTY_STATE);
  } catch {
    /* ignore */
  }
});

async function persist(next: StoredState) {
  if (backend === "idb") {
    if (hasLocalChanges(next)) await idbSet(IDB_STATE_KEY, next);
    else await idbDelete(IDB_STATE_KEY);
  } else {
    if (hasLocalChanges(next)) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  }
}

let writeChain: Promise<void> = Promise.resolve();

/** Optimistically apply `next`, then save. Reverts and throws StorageFullError if saving fails. */
async function commit(next: StoredState) {
  const prev = state;
  setState(next);
  const write = writeChain.then(() => persist(next));
  writeChain = write.catch(() => {});
  try {
    await write;
    requestPersistentStorage();
    channel?.postMessage("changed");
  } catch {
    setState(prev);
    throw new StorageFullError();
  }
}

export type NewArtworkInput = Omit<Artwork, "id" | "dateCreated"> & { dateCreated?: string };

/** Sparks need a title or original memo; finished pieces retain their required context. */
export function canCreateEntry(input: Pick<NewArtworkInput, "status" | "title" | "audioUrl" | "eraLabel" | "emotionTag" | "initialDriveNote">): boolean {
  if (input.status === "spark") return Boolean(input.title.trim() || input.audioUrl);
  return Boolean(input.title.trim() && input.eraLabel.trim() && input.emotionTag.trim() && input.initialDriveNote.trim());
}

export async function addArtwork(input: NewArtworkInput): Promise<Artwork> {
  await hydrated;
  if (!canCreateEntry(input)) throw new Error("Add a title or memo for a Spark, or fill in the piece's title, era, feeling and initial drive.");
  if (input.parentId && !merged.some((a) => a.id === input.parentId)) throw new Error("The root for this direction no longer exists.");
  const title = input.title.trim() || "Untitled Spark";
  const base = slugify(title);
  const taken = new Set(merged.map((a) => a.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  const artwork: Artwork = { ...input, title, id, dateCreated: input.dateCreated ?? todayISODate() };
  await commit({ ...state, entries: [artwork, ...state.entries] });
  return artwork;
}

/** Attach the original memo to a piece that has none yet. */
export async function attachVoiceMemo(artworkId: string, memo: VoiceMemo) {
  await hydrated;
  const artwork = merged.find((a) => a.id === artworkId);
  if (!artwork) throw new Error("This piece no longer exists.");
  await commit(withOriginalMemo(state, artwork, memo));
}

export async function addRevisitMemo(
  artworkId: string,
  take: { audioUrl: string; durationSeconds: number; recordedAt: string },
): Promise<RevisitMemo> {
  await hydrated;
  const revisit: RevisitMemo = {
    id: `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    audioUrl: take.audioUrl,
    durationSec: take.durationSeconds,
    recordedAt: take.recordedAt,
    label: revisitLabel(take.recordedAt),
  };
  await commit(withRevisitMemo(state, artworkId, revisit));
  return revisit;
}

/** Advance/dismiss the spaced-repetition resurfacing reminder for a piece. */
export async function snoozeResurface(artworkId: string, now = new Date()): Promise<void> {
  await hydrated;
  const artwork = merged.find((a) => a.id === artworkId);
  if (!artwork) return;
  const resurfaces = {
    ...(state.resurfaces ?? {}),
    [artworkId]: {
      lastResurfacedAt: now.toISOString(),
      resurfaceStep: nextResurfaceStep(artwork.resurfaceStep),
    },
  };
  await commit({ ...state, resurfaces });
}

/** Add a spatial voice pin to an artwork's media. */
export async function addVoicePin(artworkId: string, pin: Omit<VoicePin, "id">): Promise<VoicePin> {
  await hydrated;
  const newPin: VoicePin = {
    ...pin,
    id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  };
  const existing = state.pins?.[artworkId] ?? [];
  const pins = {
    ...(state.pins ?? {}),
    [artworkId]: [...existing, newPin],
  };
  await commit({ ...state, pins });
  return newPin;
}

export async function resetDemoData() {
  await hydrated;
  await commit(EMPTY_STATE);
}

/** JSON text of everything added in this browser. */
export async function exportArchive(): Promise<string> {
  await hydrated;
  return JSON.stringify(buildArchive(state));
}

export async function importArchive(text: string): Promise<ImportSummary> {
  await hydrated;
  const incoming = parseArchive(text);
  const { state: next, added } = mergeImported(state, incoming);
  if (added.entries || added.memos || added.revisits) await commit(next);
  return added;
}

// ---------- hooks used by pages ----------

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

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

/** False until saved entries have been loaded from the browser. */
export function useStoreReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready);
}
