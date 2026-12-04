import { afterEach, describe, expect, it, vi } from "vitest";
import { artworks } from "./artworks";

function setupBrowserEnv() {
  const stores = new Map<string, Map<string, unknown>>();
  let currentVersion = 0;
  let failNextStatePut = false;
  const schedule = (fn: () => void) => {
    Promise.resolve().then(fn);
  };

  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
  // Simple serialized Web Lock simulation
  let lockChain = Promise.resolve();
  vi.stubGlobal("navigator", {
    locks: {
      request: (_name: string, fn: () => Promise<unknown>) => {
        const next = lockChain.then(fn, fn);
        lockChain = next.then(
          () => undefined,
          () => undefined,
        );
        return next;
      },
    },
    storage: {
      persist: async () => true,
      estimate: async () => ({ quota: 500 * 1024 * 1024, usage: 0 }),
    },
  });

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
              onerror?: () => void;
              error?: Error;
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
                    const r: { result?: unknown; onsuccess?: () => void; onerror?: () => void; error?: Error } = {};
                    schedule(() => {
                      if (failNextStatePut && n === "kv" && key === "state") {
                        failNextStatePut = false;
                        const err = new Error("Simulated write failure");
                        err.name = "QuotaExceededError";
                        r.error = err;
                        tx.error = err;
                        r.onerror?.();
                        tx.onerror?.();
                        return;
                      }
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

  return {
    stores,
    failNextWrite: () => {
      failNextStatePut = true;
    },
  };
}

describe("store concurrency, rollback, and archive round-trip integration", () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it("serializes concurrent mutations, isolates failed writes without clobbering, and round-trips media archives", async () => {
    vi.resetModules();
    const env = setupBrowserEnv();

    const store = await import("./artworkStore");
    const media = await import("@/lib/media");
    const db = await import("@/lib/db");

    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x01, 0x02, 0x03, 0x04]);
    const mediaRef = await media.storeMediaBlob(new Blob([audioBytes], { type: "audio/mpeg" }), "audio");

    const baseInput = {
      ...artworks[0],
      status: "spark" as const,
      title: "Concurrent One",
      audioUrl: mediaRef,
    };
    const { id: _dropId, dateCreated: _dropDate, ...input1 } = baseInput;
    const input2 = { ...input1, title: "Concurrent Two" };

    // Fire 4 concurrent mutations simultaneously
    const [a1, a2, rv, pin] = await Promise.all([
      store.addArtwork(input1),
      store.addArtwork(input2),
      store.addRevisitMemo("static-bloom", {
        audioUrl: mediaRef,
        durationSeconds: 4,
        recordedAt: "2026-11-25T10:00:00Z",
      }),
      store.addVoicePin("static-bloom", {
        xPct: 40,
        yPct: 50,
        audioUrl: mediaRef,
        durationSec: 2,
      }),
    ]);

    expect(a1.id).toBe("concurrent-one");
    expect(a2.id).toBe("concurrent-two");
    expect(rv.id).toMatch(/^rv-/);
    expect(pin.id).toMatch(/^pin-/);

    // Failed write must reject cleanly without corrupting previously saved entries
    env.failNextWrite();
    await expect(store.addArtwork({ ...input1, title: "Should Fail" })).rejects.toThrow(store.StorageFullError);

    const exportedBlob = await store.exportArchiveBlob();
    const exportedText = await exportedBlob.text();
    const parsed = store.parseArchive(exportedText);
    expect(parsed.entries.map((e) => e.id).sort()).toEqual(["concurrent-one", "concurrent-two"]);
    expect(parsed.revisits["static-bloom"]).toHaveLength(1);
    expect(parsed.pins?.["static-bloom"]).toHaveLength(1);

    // Reset removes state and immediately purges unreferenced media blobs
    await store.resetDemoData();
    expect(env.stores.get(db.MEDIA_STORE)?.size).toBe(0);

    // Re-importing the exported archive restores entries, pins, revisits, and re-populates media store
    const summary = await store.importArchive(exportedText);
    expect(summary).toEqual({ entries: 2, memos: 0, revisits: 1, pins: 1 });
    expect(env.stores.get(db.MEDIA_STORE)?.size).toBe(1);
  });
});
