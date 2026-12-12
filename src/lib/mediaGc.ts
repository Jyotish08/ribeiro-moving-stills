import type { Artwork, RevisitMemo, StoryBlock, VoicePin } from "@/data/artworks";
import {
  idbDeleteMediaBatch,
  idbGet,
  idbListMediaRecords,
  idbPutMedia,
  idbSet,
  isIndexedDBAvailable,
  normalizeToPlainBlob,
  withStorageLock,
} from "./db";
import { computeBlobSha256, dataUrlToBlob, isMediaRef, makeMediaRef, mediaHashFromRef } from "./media";

export const IDB_STATE_KEY = "state";
export const IDB_ROOMS_KEY = "rooms:v1";
export const IDB_MEDIA_MIGRATED_KEY = "media-migrated:v2";
export const MEDIA_GC_GRACE_MS = 15 * 60 * 1000;

interface StateLike {
  entries?: Artwork[];
  memos?: Record<string, { audioUrl: string; audioMeta: unknown; sealedUntil?: string }>;
  revisits?: Record<string, RevisitMemo[]>;
  resurfaces?: Record<string, unknown>;
  pins?: Record<string, VoicePin[]>;
  stories?: Record<string, StoryBlock[]>;
}

interface RoomLike {
  introAudioUrl?: string;
}

function addIfMediaRef(set: Set<string>, value: string | null | undefined): void {
  if (isMediaRef(value)) {
    set.add(mediaHashFromRef(value));
  }
}

function collectStoryBlockRefs(refs: Set<string>, blocks: StoryBlock[] | undefined): void {
  for (const b of blocks ?? []) {
    if (b.type === "media-stack" || b.type === "media-strip") {
      for (const item of b.items) addIfMediaRef(refs, item.src);
    } else if (b.type === "audio") {
      addIfMediaRef(refs, b.audioUrl);
    }
  }
}

/** Collect every SHA-256 hash referenced by stored artworks, memos, revisits, pins, stories, and rooms. */
export function collectReferencedMediaHashes(
  storedState: StateLike | null | undefined,
  rooms: RoomLike[] | null | undefined,
): Set<string> {
  const refs = new Set<string>();

  for (const entry of storedState?.entries ?? []) {
    if (entry.mediaPreview.kind === "image") {
      addIfMediaRef(refs, entry.mediaPreview.src);
    } else if (entry.mediaPreview.kind === "video") {
      addIfMediaRef(refs, entry.mediaPreview.src);
      addIfMediaRef(refs, entry.mediaPreview.poster);
    } else {
      addIfMediaRef(refs, entry.mediaPreview.poster);
    }
    addIfMediaRef(refs, entry.audioUrl);
    for (const r of entry.revisitMemos ?? []) addIfMediaRef(refs, r.audioUrl);
    for (const p of entry.voicePins ?? []) addIfMediaRef(refs, p.audioUrl);
    collectStoryBlockRefs(refs, entry.storyBlocks);
  }

  for (const memo of Object.values(storedState?.memos ?? {})) {
    addIfMediaRef(refs, memo?.audioUrl);
  }

  for (const list of Object.values(storedState?.revisits ?? {})) {
    for (const r of list ?? []) addIfMediaRef(refs, r?.audioUrl);
  }

  for (const list of Object.values(storedState?.pins ?? {})) {
    for (const p of list ?? []) addIfMediaRef(refs, p?.audioUrl);
  }

  for (const blocks of Object.values(storedState?.stories ?? {})) {
    collectStoryBlockRefs(refs, blocks);
  }

  for (const room of rooms ?? []) {
    addIfMediaRef(refs, room?.introAudioUrl);
  }

  return refs;
}

export interface ReconcileOptions {
  ignoreGraceWindow?: boolean;
  now?: number;
}

/**
 * Must be called while already holding `ara-storage-lock`.
 * Reads both artwork state and rooms directly from IndexedDB so unhydrated
 * in-memory module state can never cause premature deletion.
 */
export async function reconcileOrphanedMediaLocked(options: ReconcileOptions = {}): Promise<string[]> {
  if (!isIndexedDBAvailable()) return [];
  const { ignoreGraceWindow = false, now = Date.now() } = options;

  const [storedState, rooms, mediaRecords] = await Promise.all([
    idbGet<StateLike>(IDB_STATE_KEY),
    idbGet<RoomLike[]>(IDB_ROOMS_KEY),
    idbListMediaRecords(),
  ]);

  if (mediaRecords.length === 0) return [];
  const referenced = collectReferencedMediaHashes(storedState, rooms);

  const orphans: string[] = [];
  for (const { hash, record } of mediaRecords) {
    if (referenced.has(hash)) continue;
    const ageMs = now - (typeof record.createdAt === "number" ? record.createdAt : 0);
    if (!ignoreGraceWindow && ageMs < MEDIA_GC_GRACE_MS) continue;
    orphans.push(hash);
  }

  if (orphans.length > 0) {
    await idbDeleteMediaBatch(orphans);
  }
  return orphans;
}

/** Reconcile orphaned media blobs under the cross-tab storage lock. */
export function reconcileOrphanedMedia(options: ReconcileOptions = {}): Promise<string[]> {
  return withStorageLock(() => reconcileOrphanedMediaLocked(options));
}

async function externalizeUrl(
  url: string,
  fallbackMime: string,
): Promise<{ url: string; migrated: boolean; failed: boolean }> {
  if (!url.startsWith("data:")) {
    return { url, migrated: false, failed: false };
  }
  try {
    const rawBlob = dataUrlToBlob(url);
    const mimeType = rawBlob.type || fallbackMime;
    const blob = normalizeToPlainBlob(rawBlob, mimeType);
    const hash = await computeBlobSha256(blob);
    await idbPutMedia(hash, { blob, mimeType, createdAt: Date.now() });
    return { url: makeMediaRef(hash), migrated: true, failed: false };
  } catch {
    return { url, migrated: false, failed: true };
  }
}

async function externalizeStoryBlocks(
  blocks: StoryBlock[] | undefined,
): Promise<{ blocks: StoryBlock[] | undefined; changed: boolean; allSucceeded: boolean }> {
  if (!blocks?.length) return { blocks, changed: false, allSucceeded: true };
  let changed = false;
  let allSucceeded = true;
  const next = await Promise.all(
    blocks.map(async (b) => {
      if (b.type === "media-stack" || b.type === "media-strip") {
        const items = await Promise.all(
          b.items.map(async (item) => {
            if (!item.src.startsWith("data:")) return item;
            const res = await externalizeUrl(item.src, "image/jpeg");
            if (res.failed) allSucceeded = false;
            if (res.migrated) {
              changed = true;
              return { ...item, src: res.url };
            }
            return item;
          }),
        );
        return { ...b, items };
      }
      if (b.type === "audio" && b.audioUrl.startsWith("data:")) {
        const res = await externalizeUrl(b.audioUrl, "audio/webm");
        if (res.failed) allSucceeded = false;
        if (res.migrated) {
          changed = true;
          return { ...b, audioUrl: res.url };
        }
      }
      return b;
    }),
  );
  return { blocks: next, changed, allSucceeded };
}

/** Extract inline base64 data: URLs from a StoredState object into the "media" IDB store. */
export async function externalizeStateDataUrls<T extends StateLike>(
  state: T,
): Promise<{ state: T; changed: boolean; allSucceeded: boolean }> {
  let changed = false;
  let allSucceeded = true;

  const entries = await Promise.all(
    (state.entries ?? []).map(async (entry) => {
      let entryChanged = false;
      let mediaPreview = entry.mediaPreview;

      if (mediaPreview.kind === "image" && mediaPreview.src.startsWith("data:")) {
        const res = await externalizeUrl(mediaPreview.src, "image/jpeg");
        if (res.failed) allSucceeded = false;
        if (res.migrated) {
          mediaPreview = { ...mediaPreview, src: res.url };
          entryChanged = true;
        }
      } else if (mediaPreview.kind === "video") {
        let src = mediaPreview.src;
        let poster = mediaPreview.poster;
        if (src.startsWith("data:")) {
          const res = await externalizeUrl(src, "video/mp4");
          if (res.failed) allSucceeded = false;
          if (res.migrated) {
            src = res.url;
            entryChanged = true;
          }
        }
        if (poster.startsWith("data:")) {
          const res = await externalizeUrl(poster, "image/jpeg");
          if (res.failed) allSucceeded = false;
          if (res.migrated) {
            poster = res.url;
            entryChanged = true;
          }
        }
        if (entryChanged) {
          mediaPreview = { ...mediaPreview, src, poster };
        }
      } else if (mediaPreview.kind === "interactive-ui" && mediaPreview.poster.startsWith("data:")) {
        const res = await externalizeUrl(mediaPreview.poster, "image/jpeg");
        if (res.failed) allSucceeded = false;
        if (res.migrated) {
          mediaPreview = { ...mediaPreview, poster: res.url };
          entryChanged = true;
        }
      }

      let audioUrl = entry.audioUrl;
      if (audioUrl && audioUrl.startsWith("data:")) {
        const res = await externalizeUrl(audioUrl, "audio/webm");
        if (res.failed) allSucceeded = false;
        if (res.migrated) {
          audioUrl = res.url;
          entryChanged = true;
        }
      }

      let revisitMemos = entry.revisitMemos;
      if (revisitMemos?.length) {
        revisitMemos = await Promise.all(
          revisitMemos.map(async (r) => {
            if (!r.audioUrl.startsWith("data:")) return r;
            const res = await externalizeUrl(r.audioUrl, "audio/webm");
            if (res.failed) allSucceeded = false;
            if (res.migrated) {
              entryChanged = true;
              return { ...r, audioUrl: res.url };
            }
            return r;
          }),
        );
      }

      let voicePins = entry.voicePins;
      if (voicePins?.length) {
        voicePins = await Promise.all(
          voicePins.map(async (p) => {
            if (!p.audioUrl.startsWith("data:")) return p;
            const res = await externalizeUrl(p.audioUrl, "audio/webm");
            if (res.failed) allSucceeded = false;
            if (res.migrated) {
              entryChanged = true;
              return { ...p, audioUrl: res.url };
            }
            return p;
          }),
        );
      }

      const storyRes = await externalizeStoryBlocks(entry.storyBlocks);
      if (!storyRes.allSucceeded) allSucceeded = false;
      if (storyRes.changed) entryChanged = true;

      if (entryChanged) {
        changed = true;
        return {
          ...entry,
          mediaPreview,
          audioUrl,
          ...(revisitMemos ? { revisitMemos } : {}),
          ...(voicePins ? { voicePins } : {}),
          ...(storyRes.blocks ? { storyBlocks: storyRes.blocks } : {}),
        };
      }
      return entry;
    }),
  );

  const memos: Record<string, { audioUrl: string; audioMeta: unknown; sealedUntil?: string }> = {};
  for (const [id, memo] of Object.entries(state.memos ?? {})) {
    if (memo?.audioUrl?.startsWith("data:")) {
      const res = await externalizeUrl(memo.audioUrl, "audio/webm");
      if (res.failed) allSucceeded = false;
      if (res.migrated) {
        changed = true;
        memos[id] = { ...memo, audioUrl: res.url };
        continue;
      }
    }
    memos[id] = memo;
  }

  const revisits: Record<string, RevisitMemo[]> = {};
  for (const [id, list] of Object.entries(state.revisits ?? {})) {
    revisits[id] = await Promise.all(
      (list ?? []).map(async (r) => {
        if (!r?.audioUrl?.startsWith("data:")) return r;
        const res = await externalizeUrl(r.audioUrl, "audio/webm");
        if (res.failed) allSucceeded = false;
        if (res.migrated) {
          changed = true;
          return { ...r, audioUrl: res.url };
        }
        return r;
      }),
    );
  }

  let pins: Record<string, VoicePin[]> | undefined;
  if (state.pins) {
    pins = {};
    for (const [id, list] of Object.entries(state.pins)) {
      pins[id] = await Promise.all(
        (list ?? []).map(async (p) => {
          if (!p?.audioUrl?.startsWith("data:")) return p;
          const res = await externalizeUrl(p.audioUrl, "audio/webm");
          if (res.failed) allSucceeded = false;
          if (res.migrated) {
            changed = true;
            return { ...p, audioUrl: res.url };
          }
          return p;
        }),
      );
    }
  }

  let stories: Record<string, StoryBlock[]> | undefined;
  if (state.stories) {
    stories = {};
    for (const [id, blocks] of Object.entries(state.stories)) {
      const res = await externalizeStoryBlocks(blocks);
      if (!res.allSucceeded) allSucceeded = false;
      if (res.changed) changed = true;
      stories[id] = res.blocks ?? blocks;
    }
  }

  if (!changed) {
    return { state, changed: false, allSucceeded };
  }

  return {
    state: {
      ...state,
      entries,
      memos,
      revisits,
      ...(pins ? { pins } : {}),
      ...(stories ? { stories } : {}),
    },
    changed: true,
    allSucceeded,
  };
}

/**
 * One-time, idempotent migration extracting legacy inline `data:` URLs from
 * `"kv" -> "state"` and `"kv" -> "rooms:v1"` into the `"media"` IDB object store.
 * Must be called while holding `ara-storage-lock`.
 */
export async function migrateInlineDataUrlsToMediaStoreLocked(): Promise<{
  migratedState: boolean;
  migratedRooms: boolean;
}> {
  if (!isIndexedDBAvailable()) {
    return { migratedState: false, migratedRooms: false };
  }
  const already = await idbGet<boolean>(IDB_MEDIA_MIGRATED_KEY);
  if (already) {
    return { migratedState: false, migratedRooms: false };
  }

  let migratedState = false;
  let migratedRooms = false;
  let allSucceeded = true;

  const storedState = await idbGet<StateLike>(IDB_STATE_KEY);
  if (storedState) {
    const res = await externalizeStateDataUrls(storedState);
    if (!res.allSucceeded) allSucceeded = false;
    if (res.changed) {
      await idbSet(IDB_STATE_KEY, res.state);
      migratedState = true;
    }
  }

  const storedRooms = await idbGet<RoomLike[]>(IDB_ROOMS_KEY);
  if (Array.isArray(storedRooms)) {
    let roomsChanged = false;
    const nextRooms = await Promise.all(
      storedRooms.map(async (room) => {
        if (!room?.introAudioUrl?.startsWith("data:")) return room;
        const res = await externalizeUrl(room.introAudioUrl, "audio/webm");
        if (res.failed) allSucceeded = false;
        if (res.migrated) {
          roomsChanged = true;
          return { ...room, introAudioUrl: res.url };
        }
        return room;
      }),
    );
    if (roomsChanged) {
      await idbSet(IDB_ROOMS_KEY, nextRooms);
      migratedRooms = true;
    }
  }

  if (allSucceeded) {
    await idbSet(IDB_MEDIA_MIGRATED_KEY, true);
  }

  return { migratedState, migratedRooms };
}
