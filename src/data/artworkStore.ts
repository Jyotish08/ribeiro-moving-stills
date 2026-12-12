import { useSyncExternalStore } from "react";
import digitalCat from "@/assets/digital-cat.jpg";
import neonPortrait from "@/assets/neon-portrait.jpg";
import watercolorFlora from "@/assets/watercolor-flora.jpg";
import synthwavePalm from "@/assets/synthwave-palm.jpg";
import holographicBust from "@/assets/holographic-bust.jpg";
import forestDeer from "@/assets/forest-deer.jpg";
import {
  artworks as seedArtworks,
  formatArtworkDate,
  type Artwork,
  type AudioMeta,
  type RevisitMemo,
  type StoryBlock,
  type VoicePin,
} from "./artworks";
import { nextResurfaceStep } from "./resurface";
import {
  idbDelete,
  idbGet,
  idbGetMedia,
  idbSet,
  isIndexedDBAvailable,
  normalizeToPlainBlob,
  requestPersistentStorage,
  withStorageLock,
} from "@/lib/db";
import { isMediaRef, mediaHashFromRef } from "@/lib/media";
import {
  externalizeStateDataUrls,
  IDB_STATE_KEY,
  migrateInlineDataUrlsToMediaStoreLocked,
  reconcileOrphanedMediaLocked,
} from "@/lib/mediaGc";

/**
 * Browser-only persistence for creator input.
 * Seed pieces stay in artworks.ts; this layer adds the creator's own entries,
 * original memos recorded later, and append-only revisit notes — saved to IndexedDB.
 */

/** Old localStorage key (Stage 2). Migrated into IndexedDB on first load. */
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
  sealedUntil?: string;
  waveformPeaks?: number[];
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
  /** Editorial story blocks added/edited per artwork id. */
  stories?: Record<string, StoryBlock[]>;
  /** Seed artwork IDs explicitly removed by the user in this browser. */
  deletedSeedIds?: string[];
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
  if (raw.stories && typeof raw.stories === "object" && Object.keys(raw.stories).length > 0) {
    base.stories = raw.stories;
  }
  if (Array.isArray(raw.deletedSeedIds) && raw.deletedSeedIds.length > 0) {
    base.deletedSeedIds = raw.deletedSeedIds;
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
  const deletedSeeds = new Set(state.deletedSeedIds ?? []);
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
    const storyBlocks = state.stories?.[a.id] ?? a.storyBlocks;
    return {
      ...a,
      mediaPreview,
      ...(memo
        ? {
            audioUrl: memo.audioUrl,
            audioMeta: memo.audioMeta,
            ...(memo.sealedUntil ? { sealedUntil: memo.sealedUntil } : {}),
            ...(memo.waveformPeaks ? { waveformPeaks: memo.waveformPeaks } : {}),
          }
        : {}),
      ...(revisitMemos.length ? { revisitMemos } : {}),
      ...(resurface
        ? { lastResurfacedAt: resurface.lastResurfacedAt, resurfaceStep: resurface.resurfaceStep }
        : {}),
      ...(voicePins?.length ? { voicePins } : {}),
      ...(storyBlocks?.length ? { storyBlocks } : {}),
    };
  };
  const visibleSeed = seed.filter((s) => !deletedSeeds.has(s.id));
  const all = [...state.entries, ...visibleSeed].map(apply);
  // Stable sort keeps newer-added creator entries ahead of anything on the same day.
  return all.sort((a, b) => b.dateCreated.localeCompare(a.dateCreated));
}

export function hasLocalChanges(state: StoredState): boolean {
  return (
    state.entries.length > 0 ||
    Object.keys(state.memos).length > 0 ||
    Object.values(state.revisits).some((r) => r.length > 0) ||
    Object.keys(state.resurfaces ?? {}).length > 0 ||
    Object.values(state.pins ?? {}).some((p) => p.length > 0) ||
    Object.keys(state.stories ?? {}).length > 0 ||
    (state.deletedSeedIds?.length ?? 0) > 0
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

/** Current Month YYYY chapter label, e.g. "December 2026". */
export function currentMonthEra(now = new Date()): string {
  return now.toLocaleDateString("en-US", { month: "long", year: "numeric" });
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

function isSafeId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && !id.includes("..") && /^[a-zA-Z0-9._-]+$/.test(id) && id !== ".";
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
  const validEntries = data.entries.every(
    (e) => e && isSafeId(e.id) && typeof e.title === "string" && typeof e.dateCreated === "string" && e.mediaPreview,
  );
  const validPins = !data.pins || Object.values(data.pins).every((list) => Array.isArray(list) && list.every((p) => p && isSafeId(p.id)));
  const validRevisits = Object.values(data.revisits).every((list) => Array.isArray(list) && list.every((r) => r && isSafeId(r.id)));
  if (!validEntries || !validPins || !validRevisits) {
    throw new ArchiveError("Some pieces in this archive are incomplete or malformed, so nothing was imported.");
  }
  return data;
}

export interface ImportSummary {
  entries: number;
  memos: number;
  revisits: number;
  pins?: number;
}

function unionPins(a: VoicePin[] = [], b: VoicePin[] = []): VoicePin[] {
  const seen = new Set(a.map((p) => p.id));
  return [...a, ...b.filter((p) => !seen.has(p.id))];
}

/**
 * Add everything from `incoming` that isn't already here.
 * Existing pieces, original memos, revisit notes and spatial pins are never overwritten.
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

  let pinCount = 0;
  let pins: Record<string, VoicePin[]> | undefined;
  if (current.pins || incoming.pins) {
    pins = { ...(current.pins ?? {}) };
    for (const [id, list] of Object.entries(incoming.pins ?? {})) {
      const before = pins[id]?.length ?? 0;
      pins[id] = unionPins(pins[id], list);
      pinCount += pins[id].length - before;
    }
  }

  let stories: Record<string, StoryBlock[]> | undefined;
  if (current.stories || incoming.stories) {
    stories = { ...(incoming.stories ?? {}), ...(current.stories ?? {}) };
  }

  return {
    state: {
      entries: [...newEntries, ...current.entries],
      memos,
      revisits,
      ...(resurfaces && Object.keys(resurfaces).length > 0 ? { resurfaces } : {}),
      ...(pins && Object.keys(pins).length > 0 ? { pins } : {}),
      ...(stories && Object.keys(stories).length > 0 ? { stories } : {}),
      ...(current.deletedSeedIds?.length ? { deletedSeedIds: current.deletedSeedIds } : {}),
    },
    added: {
      entries: newEntries.length,
      memos: newMemoIds.length,
      revisits: revisitCount,
      ...(pinCount > 0 ? { pins: pinCount } : {}),
    },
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
let backend: "idb" | "local" = isIndexedDBAvailable() ? "idb" : "local";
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
  await withStorageLock(async () => {
    const legacy = readLegacy();
    let next: StoredState;
    if (!isIndexedDBAvailable()) {
      backend = "local";
      next = legacy ?? EMPTY_STATE;
    } else {
      try {
        const stored = await readStored();
        next = migrateLegacy(stored, legacy);
        if (legacy) {
          const ext = await externalizeStateDataUrls(next);
          next = ext.state;
          await idbSet(IDB_STATE_KEY, next);
          localStorage.removeItem(STORAGE_KEY);
        }
        const mig = await migrateInlineDataUrlsToMediaStoreLocked();
        if (mig.migratedState) {
          next = (await readStored()) ?? next;
        }
        await reconcileOrphanedMediaLocked().catch(() => {});
      } catch {
        backend = "local";
        next = legacy ?? EMPTY_STATE;
      }
    }
    ready = true;
    setState(next);
  });
}

const hydrated: Promise<void> = isBrowser ? hydrate() : Promise.resolve();

channel?.addEventListener("message", async () => {
  if (backend !== "idb") return;
  try {
    const latest = await withStorageLock(async () => (await readStored()) ?? EMPTY_STATE);
    setState(latest);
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

/**
 * Serialized cross-tab read-modify-write under `ara-storage-lock`.
 * Re-reads the latest persisted state inside the lock before computing `mutator`,
 * and updates in-memory state only after persistence succeeds.
 */
async function mutateState<R>(
  mutator: (latest: StoredState, latestMerged: Artwork[]) => { next: StoredState; result: R; skipPersist?: boolean },
): Promise<R> {
  await hydrated;
  return withStorageLock(async () => {
    const latest = backend === "idb" ? ((await readStored()) ?? EMPTY_STATE) : (readLegacy() ?? state);
    const latestMerged = mergeArtworks(seedArtworks, latest);
    const { next, result, skipPersist } = mutator(latest, latestMerged);
    if (!skipPersist) {
      try {
        await persist(next);
      } catch {
        throw new StorageFullError();
      }
      setState(next);
      requestPersistentStorage();
      channel?.postMessage("changed");
    } else {
      setState(latest);
    }
    return result;
  });
}

export type NewArtworkInput = Omit<Artwork, "id" | "dateCreated"> & { dateCreated?: string };

/** Sparks need a title or original memo; finished pieces retain their required context. */
export function canCreateEntry(input: Pick<NewArtworkInput, "status" | "title" | "audioUrl" | "eraLabel" | "emotionTag" | "initialDriveNote">): boolean {
  if (input.status === "spark") return Boolean(input.title.trim() || input.audioUrl);
  return Boolean(input.title.trim() && input.eraLabel.trim() && input.emotionTag.trim() && input.initialDriveNote.trim());
}

export async function addArtwork(input: NewArtworkInput): Promise<Artwork> {
  if (!canCreateEntry(input)) throw new Error("Add a title or memo for a Spark, or fill in the piece's title, era, feeling and initial drive.");
  return mutateState((latest, latestMerged) => {
    if (input.parentId && !latestMerged.some((a) => a.id === input.parentId)) {
      throw new Error("The root for this direction no longer exists.");
    }
    const title = input.title.trim() || "Untitled Spark";
    const base = slugify(title);
    const taken = new Set([...latestMerged.map((a) => a.id), ...seedArtworks.map((a) => a.id)]);
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    const artwork: Artwork = { ...input, title, id, dateCreated: input.dateCreated ?? todayISODate() };
    return { next: { ...latest, entries: [artwork, ...latest.entries] }, result: artwork };
  });
}

/** Attach the original memo to a piece that has none yet. */
export async function attachVoiceMemo(artworkId: string, memo: VoiceMemo) {
  return mutateState((latest, latestMerged) => {
    const artwork = latestMerged.find((a) => a.id === artworkId);
    if (!artwork) throw new Error("This piece no longer exists.");
    return { next: withOriginalMemo(latest, artwork, memo), result: undefined };
  });
}

export async function addRevisitMemo(
  artworkId: string,
  take: { audioUrl: string; durationSeconds: number; recordedAt: string; note?: string; waveformPeaks?: number[] },
): Promise<RevisitMemo> {
  return mutateState((latest, latestMerged) => {
    if (!latestMerged.some((a) => a.id === artworkId)) {
      throw new Error("This piece no longer exists.");
    }
    const revisit: RevisitMemo = {
      id: `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      audioUrl: take.audioUrl,
      durationSec: take.durationSeconds,
      recordedAt: take.recordedAt,
      label: revisitLabel(take.recordedAt),
      ...(take.note?.trim() ? { note: take.note.trim() } : {}),
      ...(take.waveformPeaks?.length ? { waveformPeaks: take.waveformPeaks } : {}),
    };
    return { next: withRevisitMemo(latest, artworkId, revisit), result: revisit };
  });
}

/** Save Editorial Story Mode blocks for any artwork. */
export async function updateArtworkStory(artworkId: string, storyBlocks: StoryBlock[]): Promise<void> {
  return mutateState((latest, latestMerged) => {
    if (!latestMerged.some((a) => a.id === artworkId)) {
      throw new Error("This piece no longer exists.");
    }
    const isCreatorEntry = latest.entries.some((e) => e.id === artworkId);
    if (isCreatorEntry) {
      const entries = latest.entries.map((e) =>
        e.id === artworkId ? { ...e, storyBlocks } : e,
      );
      const nextStories = { ...(latest.stories ?? {}) };
      delete nextStories[artworkId];
      return {
        next: {
          ...latest,
          entries,
          ...(Object.keys(nextStories).length > 0 ? { stories: nextStories } : { stories: undefined }),
        },
        result: undefined,
      };
    }
    const stories = { ...(latest.stories ?? {}), [artworkId]: storyBlocks };
    return { next: { ...latest, stories }, result: undefined };
  });
}

/** Remove an artwork from the local studio. */
export async function deleteArtwork(artworkId: string): Promise<void> {
  await mutateState((latest) => {
    const isSeed = seedArtworks.some((s) => s.id === artworkId);
    const entries = latest.entries.filter((e) => e.id !== artworkId);
    const memos = { ...latest.memos };
    delete memos[artworkId];
    const revisits = { ...latest.revisits };
    delete revisits[artworkId];
    const resurfaces = latest.resurfaces ? { ...latest.resurfaces } : undefined;
    if (resurfaces) delete resurfaces[artworkId];
    const pins = latest.pins ? { ...latest.pins } : undefined;
    if (pins) delete pins[artworkId];
    const stories = latest.stories ? { ...latest.stories } : undefined;
    if (stories) delete stories[artworkId];
    const deletedSeedIds = isSeed
      ? Array.from(new Set([...(latest.deletedSeedIds ?? []), artworkId]))
      : latest.deletedSeedIds;

    return {
      next: {
        entries,
        memos,
        revisits,
        ...(resurfaces && Object.keys(resurfaces).length > 0 ? { resurfaces } : {}),
        ...(pins && Object.keys(pins).length > 0 ? { pins } : {}),
        ...(stories && Object.keys(stories).length > 0 ? { stories } : {}),
        ...(deletedSeedIds && deletedSeedIds.length > 0 ? { deletedSeedIds } : {}),
      },
      result: undefined,
    };
  });
  if (backend === "idb") {
    await withStorageLock(() => reconcileOrphanedMediaLocked({ ignoreGraceWindow: true }).catch(() => []));
  }
}

/** Advance/dismiss the spaced-repetition resurfacing reminder for a piece. */
export async function snoozeResurface(artworkId: string, now = new Date()): Promise<void> {
  return mutateState((latest, latestMerged) => {
    const artwork = latestMerged.find((a) => a.id === artworkId);
    if (!artwork) return { next: latest, result: undefined, skipPersist: true };
    const resurfaces = {
      ...(latest.resurfaces ?? {}),
      [artworkId]: {
        lastResurfacedAt: now.toISOString(),
        resurfaceStep: nextResurfaceStep(artwork.resurfaceStep),
      },
    };
    return { next: { ...latest, resurfaces }, result: undefined };
  });
}

/** Add a spatial voice pin to an artwork's media. */
export async function addVoicePin(artworkId: string, pin: Omit<VoicePin, "id">): Promise<VoicePin> {
  return mutateState((latest, latestMerged) => {
    if (!latestMerged.some((a) => a.id === artworkId)) {
      throw new Error("This piece no longer exists.");
    }
    const newPin: VoicePin = {
      ...pin,
      id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const existing = latest.pins?.[artworkId] ?? [];
    const pins = {
      ...(latest.pins ?? {}),
      [artworkId]: [...existing, newPin],
    };
    return { next: { ...latest, pins }, result: newPin };
  });
}

export async function resetDemoData() {
  await hydrated;
  await withStorageLock(async () => {
    try {
      await persist(EMPTY_STATE);
    } catch {
      throw new StorageFullError();
    }
    setState(EMPTY_STATE);
    requestPersistentStorage();
    channel?.postMessage("changed");
    if (backend === "idb") {
      await reconcileOrphanedMediaLocked({ ignoreGraceWindow: true }).catch(() => {});
    }
  });
}

// ---------- Chunked Blob Archive Export / Import ----------

const BASE64_CHUNK_BYTES = 3 * 512 * 1024; // 1.5 MB (divisible by 3 for padding-free chunks)

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const stride = 8192;
  for (let i = 0; i < bytes.length; i += stride) {
    binary += String.fromCharCode(...bytes.subarray(i, i + stride));
  }
  return btoa(binary);
}

function tokenizeStoryBlocks(blocks: StoryBlock[] | undefined, tok: (val: string) => string): StoryBlock[] | undefined {
  if (!blocks) return undefined;
  return blocks.map((b) => {
    if (b.type === "media-stack" || b.type === "media-strip") {
      return { ...b, items: b.items.map((item) => ({ ...item, src: tok(item.src) })) };
    }
    if (b.type === "audio") {
      return { ...b, audioUrl: tok(b.audioUrl) };
    }
    return b;
  });
}

function replaceMediaRefsWithTokens(
  source: StoredState,
): { tokenized: StoredState; tokens: Map<string, string> } {
  const tokens = new Map<string, string>();
  let seq = 0;
  const tok = (val: string): string => {
    if (!isMediaRef(val)) return val;
    const token = `__ARA_MEDIA_REF_${seq++}__`;
    tokens.set(token, val);
    return token;
  };

  const entries = source.entries.map((e) => {
    let mediaPreview = e.mediaPreview;
    if (mediaPreview.kind === "image") {
      mediaPreview = { ...mediaPreview, src: tok(mediaPreview.src) };
    } else if (mediaPreview.kind === "video") {
      mediaPreview = { ...mediaPreview, src: tok(mediaPreview.src), poster: tok(mediaPreview.poster) };
    } else {
      mediaPreview = { ...mediaPreview, poster: tok(mediaPreview.poster) };
    }
    return {
      ...e,
      mediaPreview,
      audioUrl: e.audioUrl ? tok(e.audioUrl) : null,
      ...(e.revisitMemos ? { revisitMemos: e.revisitMemos.map((r) => ({ ...r, audioUrl: tok(r.audioUrl) })) } : {}),
      ...(e.voicePins ? { voicePins: e.voicePins.map((p) => ({ ...p, audioUrl: tok(p.audioUrl) })) } : {}),
      ...(e.storyBlocks ? { storyBlocks: tokenizeStoryBlocks(e.storyBlocks, tok) } : {}),
    };
  });

  const memos: Record<string, VoiceMemo> = {};
  for (const [id, m] of Object.entries(source.memos)) {
    memos[id] = { ...m, audioUrl: tok(m.audioUrl) };
  }

  const revisits: Record<string, RevisitMemo[]> = {};
  for (const [id, list] of Object.entries(source.revisits)) {
    revisits[id] = list.map((r) => ({ ...r, audioUrl: tok(r.audioUrl) }));
  }

  let pins: Record<string, VoicePin[]> | undefined;
  if (source.pins) {
    pins = {};
    for (const [id, list] of Object.entries(source.pins)) {
      pins[id] = list.map((p) => ({ ...p, audioUrl: tok(p.audioUrl) }));
    }
  }

  let stories: Record<string, StoryBlock[]> | undefined;
  if (source.stories) {
    stories = {};
    for (const [id, blocks] of Object.entries(source.stories)) {
      stories[id] = tokenizeStoryBlocks(blocks, tok) ?? blocks;
    }
  }

  return {
    tokenized: {
      entries,
      memos,
      revisits,
      ...(source.resurfaces ? { resurfaces: source.resurfaces } : {}),
      ...(pins ? { pins } : {}),
      ...(stories ? { stories } : {}),
      ...(source.deletedSeedIds ? { deletedSeedIds: source.deletedSeedIds } : {}),
    },
    tokens,
  };
}

/**
 * Assemble an Archive v1 JSON Blob using chunked Blob parts so large embedded
 * videos/audio never force monolithic base64 string concatenation in JS heap.
 */
export async function serializeArchiveToBlob(
  source: StoredState,
  loadMedia: (hash: string) => Promise<{ blob: Blob; mimeType: string } | undefined> = idbGetMedia,
): Promise<Blob> {
  const { tokenized, tokens } = replaceMediaRefsWithTokens(source);
  const skeletonJson = JSON.stringify(buildArchive(tokenized));

  if (tokens.size === 0) {
    return new Blob([skeletonJson], { type: "application/json" });
  }

  const parts: BlobPart[] = [];
  const tokenRegex = /"__ARA_MEDIA_REF_\d+__"/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(skeletonJson)) !== null) {
    if (match.index > cursor) {
      parts.push(skeletonJson.slice(cursor, match.index));
    }
    const tokenKey = match[0].slice(1, -1);
    const ref = tokens.get(tokenKey);
    const record = ref ? await loadMedia(mediaHashFromRef(ref)) : undefined;

    if (record) {
      const safeMime = (record.mimeType || record.blob.type || "application/octet-stream").replace(/["\\\r\n]/g, "");
      parts.push(`"data:${safeMime};base64,`);
      const blob = normalizeToPlainBlob(record.blob, safeMime);
      for (let offset = 0; offset < blob.size; offset += BASE64_CHUNK_BYTES) {
        const slice = blob.slice(offset, Math.min(blob.size, offset + BASE64_CHUNK_BYTES));
        const bytes = new Uint8Array(await slice.arrayBuffer());
        parts.push(new Blob([bytesToBase64(bytes)], { type: "text/plain" }));
      }
      parts.push('"');
    } else {
      parts.push(JSON.stringify(ref ?? ""));
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < skeletonJson.length) {
    parts.push(skeletonJson.slice(cursor));
  }

  return new Blob(parts, { type: "application/json" });
}

/** Export everything added in this browser as a chunked JSON Blob. */
export async function exportArchiveBlob(): Promise<Blob> {
  await hydrated;
  const current = await withStorageLock(async () =>
    backend === "idb" ? ((await readStored()) ?? EMPTY_STATE) : (readLegacy() ?? state),
  );
  return serializeArchiveToBlob(current);
}

/** JSON text of everything added in this browser. */
export async function exportArchive(): Promise<string> {
  const blob = await exportArchiveBlob();
  return blob.text();
}

export async function importArchive(text: string): Promise<ImportSummary> {
  await hydrated;
  const parsed = parseArchive(text);
  return withStorageLock(async () => {
    const latest = backend === "idb" ? ((await readStored()) ?? EMPTY_STATE) : (readLegacy() ?? state);
    const incoming =
      backend === "idb" && isIndexedDBAvailable() ? (await externalizeStateDataUrls(parsed)).state : parsed;
    const { state: next, added } = mergeImported(latest, incoming);
    if (added.entries || added.memos || added.revisits || added.pins) {
      try {
        await persist(next);
      } catch {
        throw new StorageFullError();
      }
      setState(next);
      requestPersistentStorage();
      channel?.postMessage("changed");
    }
    return added;
  });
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
