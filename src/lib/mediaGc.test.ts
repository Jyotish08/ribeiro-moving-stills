import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { artworks } from "@/data/artworks";
import { idbGet, idbPutMedia, idbSet, MEDIA_STORE, resetDbConnection } from "./db";
import { makeMediaRef } from "./media";
import {
  IDB_MEDIA_MIGRATED_KEY,
  IDB_ROOMS_KEY,
  IDB_STATE_KEY,
  MEDIA_GC_GRACE_MS,
  migrateInlineDataUrlsToMediaStoreLocked,
  reconcileOrphanedMedia,
} from "./mediaGc";

function installFakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  let currentVersion = 0;
  const schedule = (fn: () => void) => {
    Promise.resolve().then(fn);
  };

  vi.stubGlobal("indexedDB", {
    open: (_name: string, version: number) => {
      const req: { result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void } = {};
      schedule(() => {
        req.result = {
          objectStoreNames: { contains: (n: string) => stores.has(n) },
          createObjectStore: (n: string) => {
            if (!stores.has(n)) stores.set(n, new Map());
          },
          close: () => {},
          onversionchange: null,
          onclose: null,
          transaction: () => {
            let pending = 0;
            const tx: {
              oncomplete?: () => void;
              objectStore: (n: string) => unknown;
            } = {
              objectStore: (n: string) => {
                const map = stores.get(n)!;
                const finishOp = () => {
                  pending -= 1;
                  if (pending === 0) schedule(() => tx.oncomplete?.());
                };
                return {
                  get: (key: string) => {
                    pending += 1;
                    const r: { result?: unknown; onsuccess?: () => void } = {};
                    schedule(() => {
                      r.result = map.get(key);
                      r.onsuccess?.();
                      finishOp();
                    });
                    return r;
                  },
                  put: (val: unknown, key: string) => {
                    pending += 1;
                    const r: { result?: unknown; onsuccess?: () => void } = {};
                    schedule(() => {
                      map.set(key, val);
                      r.result = key;
                      r.onsuccess?.();
                      finishOp();
                    });
                    return r;
                  },
                  delete: (key: string) => {
                    pending += 1;
                    const r: { result?: unknown; onsuccess?: () => void } = {};
                    schedule(() => {
                      map.delete(key);
                      r.onsuccess?.();
                      finishOp();
                    });
                    return r;
                  },
                  openCursor: () => {
                    pending += 1;
                    const r: { result?: unknown; onsuccess?: () => void } = {};
                    const entries = Array.from(map.entries());
                    let idx = 0;
                    const advance = () => {
                      schedule(() => {
                        if (idx >= entries.length) {
                          r.result = null;
                          r.onsuccess?.();
                          finishOp();
                          return;
                        }
                        const [key, value] = entries[idx++];
                        r.result = { key, value, continue: advance };
                        r.onsuccess?.();
                      });
                    };
                    advance();
                    return r;
                  },
                };
              },
            };
            return tx;
          },
        };
        if (currentVersion < version) {
          currentVersion = version;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  });
  return stores;
}

describe("orphan GC & legacy data: URL migration", () => {
  beforeEach(() => {
    resetDbConnection();
  });

  afterEach(() => {
    resetDbConnection();
    vi.unstubAllGlobals();
  });

  it("enforces 15-minute grace window, reads state & rooms directly from IDB, and bypasses grace on reset", async () => {
    const stores = installFakeIndexedDb();
    const lockSpy = vi.fn(async (_name: string, fn: () => Promise<unknown>) => fn());
    vi.stubGlobal("navigator", { locks: { request: lockSpy } });

    const now = 1_700_000_000_000;
    const entryHash = "a".repeat(64);
    const roomHash = "b".repeat(64);
    const recentOrphanHash = "c".repeat(64);
    const staleOrphanHash = "d".repeat(64);

    await idbSet(IDB_STATE_KEY, {
      entries: [
        {
          ...artworks[0],
          id: "local-entry",
          mediaPreview: { kind: "image", src: makeMediaRef(entryHash), alt: "local" },
          audioUrl: null,
        },
      ],
      memos: {},
      revisits: {},
    });
    await idbSet(IDB_ROOMS_KEY, [{ id: "rm-1", introAudioUrl: makeMediaRef(roomHash) }]);

    await idbPutMedia(entryHash, { blob: new Blob(["1"]), mimeType: "image/png", createdAt: now - MEDIA_GC_GRACE_MS * 2 });
    await idbPutMedia(roomHash, { blob: new Blob(["2"]), mimeType: "audio/webm", createdAt: now - MEDIA_GC_GRACE_MS * 2 });
    await idbPutMedia(recentOrphanHash, { blob: new Blob(["3"]), mimeType: "image/png", createdAt: now - 5 * 60 * 1000 });
    await idbPutMedia(staleOrphanHash, { blob: new Blob(["4"]), mimeType: "image/png", createdAt: now - MEDIA_GC_GRACE_MS - 1 });

    // Standard GC: deletes only stale orphan; keeps referenced hashes AND recent uncommitted upload
    const deleted = await reconcileOrphanedMedia({ now });
    expect(lockSpy).toHaveBeenCalledWith("ara-storage-lock", expect.any(Function));
    expect(deleted).toEqual([staleOrphanHash]);
    expect(stores.get(MEDIA_STORE)?.has(entryHash)).toBe(true);
    expect(stores.get(MEDIA_STORE)?.has(roomHash)).toBe(true);
    expect(stores.get(MEDIA_STORE)?.has(recentOrphanHash)).toBe(true);
    expect(stores.get(MEDIA_STORE)?.has(staleOrphanHash)).toBe(false);

    // Explicit reset bypasses grace window
    const deletedAllOrphans = await reconcileOrphanedMedia({ ignoreGraceWindow: true, now });
    expect(deletedAllOrphans).toEqual([recentOrphanHash]);
    expect(stores.get(MEDIA_STORE)?.has(recentOrphanHash)).toBe(false);
    expect(stores.get(MEDIA_STORE)?.has(entryHash)).toBe(true);
    expect(stores.get(MEDIA_STORE)?.has(roomHash)).toBe(true);
  });

  it("extracts legacy inline data: URLs from kv state and rooms into media store idempotently", async () => {
    const stores = installFakeIndexedDb();

    const imgData = "data:image/png;base64,iVBORw0KGgo=";
    const audioData = "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJt";

    await idbSet(IDB_STATE_KEY, {
      entries: [
        {
          ...artworks[0],
          id: "legacy-piece",
          mediaPreview: { kind: "image", src: imgData, alt: "legacy" },
          audioUrl: audioData,
        },
      ],
      memos: { "chromatic-burst": { audioUrl: audioData, audioMeta: { durationSeconds: 3, recordedAt: "2026-01-01" } } },
      revisits: { "static-bloom": [{ id: "rv1", audioUrl: audioData, durationSec: 2, recordedAt: "2026-01-02" }] },
      pins: { "static-bloom": [{ id: "p1", xPct: 50, yPct: 50, audioUrl: audioData, durationSec: 1 }] },
    });
    await idbSet(IDB_ROOMS_KEY, [{ id: "rm-1", introAudioUrl: audioData }]);

    const first = await migrateInlineDataUrlsToMediaStoreLocked();
    expect(first).toEqual({ migratedState: true, migratedRooms: true });
    expect(await idbGet<boolean>(IDB_MEDIA_MIGRATED_KEY)).toBe(true);
    // 2 unique payloads (imgData + audioData deduplicated across entry, memo, revisit, pin, room)
    expect(stores.get(MEDIA_STORE)?.size).toBe(2);

    const updatedState = await idbGet<{
      entries: Array<{ mediaPreview: { src: string }; audioUrl: string }>;
      memos: Record<string, { audioUrl: string }>;
      revisits: Record<string, Array<{ audioUrl: string }>>;
      pins: Record<string, Array<{ audioUrl: string }>>;
    }>(IDB_STATE_KEY);
    expect(updatedState?.entries[0].mediaPreview.src).toMatch(/^media:[0-9a-f]{64}$/);
    expect(updatedState?.entries[0].audioUrl).toMatch(/^media:[0-9a-f]{64}$/);
    expect(updatedState?.memos["chromatic-burst"].audioUrl).toBe(updatedState?.entries[0].audioUrl);
    expect(updatedState?.revisits["static-bloom"][0].audioUrl).toBe(updatedState?.entries[0].audioUrl);
    expect(updatedState?.pins["static-bloom"][0].audioUrl).toBe(updatedState?.entries[0].audioUrl);

    const updatedRooms = await idbGet<Array<{ introAudioUrl: string }>>(IDB_ROOMS_KEY);
    expect(updatedRooms?.[0].introAudioUrl).toBe(updatedState?.entries[0].audioUrl);

    // Second run is a no-op
    const second = await migrateInlineDataUrlsToMediaStoreLocked();
    expect(second).toEqual({ migratedState: false, migratedRooms: false });
  });
});
