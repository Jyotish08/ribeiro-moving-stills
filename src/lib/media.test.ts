import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearMediaUrlCache,
  computeBlobSha256,
  dataUrlToBlob,
  MAX_AUDIO_BYTES,
  OBJECT_URL_REVOKE_DELAY_MS,
  releaseMediaUrl,
  resolveMediaUrl,
  sha256HexSync,
  sniffMediaFromBytes,
  storeMediaBlob,
  validateMediaMagicBytes,
} from "./media";
import { checkStorageQuota, idbGetMedia, MEDIA_STORE, normalizeToPlainBlob, resetDbConnection } from "./db";

function installFakeIndexedDb(options: { failPut?: Error } = {}) {
  const stores = new Map<string, Map<string, unknown>>();
  let currentVersion = 0;

  const schedule = (fn: () => void) => {
    Promise.resolve().then(fn);
  };

  const fakeIdb = {
    open: (_name: string, version: number) => {
      const req: {
        result?: unknown;
        onsuccess?: () => void;
        onupgradeneeded?: () => void;
        onerror?: () => void;
      } = {};
      schedule(() => {
        const db = {
          objectStoreNames: {
            contains: (n: string) => stores.has(n),
          },
          createObjectStore: (n: string) => {
            if (!stores.has(n)) stores.set(n, new Map());
          },
          close: () => {},
          onversionchange: null as null | (() => void),
          onclose: null as null | (() => void),
          transaction: (_storeName: string, _mode: string) => {
            let pending = 0;
            const tx: {
              oncomplete?: () => void;
              onerror?: () => void;
              onabort?: () => void;
              error?: Error;
              objectStore: (n: string) => unknown;
            } = {
              objectStore: (n: string) => {
                const map = stores.get(n)!;
                const finishOp = () => {
                  pending -= 1;
                  if (pending === 0) {
                    schedule(() => tx.oncomplete?.());
                  }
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
                      if (options.failPut && n === MEDIA_STORE) {
                        r.error = options.failPut;
                        tx.error = options.failPut;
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
        req.result = db;
        if (currentVersion < version) {
          currentVersion = version;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };

  vi.stubGlobal("indexedDB", fakeIdb);
  return stores;
}

function makeFtypBox(major: string, compat: string[] = []): Uint8Array {
  const total = 16 + compat.length * 4;
  const bytes = new Uint8Array(total);
  bytes[3] = total;
  bytes.set([0x66, 0x74, 0x79, 0x70], 4); // "ftyp"
  for (let i = 0; i < 4; i++) bytes[8 + i] = major.charCodeAt(i);
  compat.forEach((b, idx) => {
    for (let i = 0; i < 4; i++) bytes[16 + idx * 4 + i] = b.charCodeAt(i);
  });
  return bytes;
}

describe("magic-byte MIME sniffing & ISO BMFF brand differentiation", () => {
  it("recognizes JPEG, PNG, GIF, and WebP images and rejects mismatched kinds", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

    expect(sniffMediaFromBytes(jpeg, "image")).toBe("image/jpeg");
    expect(sniffMediaFromBytes(png, "image")).toBe("image/png");
    expect(sniffMediaFromBytes(gif, "image")).toBe("image/gif");
    expect(sniffMediaFromBytes(webp, "image")).toBe("image/webp");
    expect(sniffMediaFromBytes(png, "video")).toBeNull();
    expect(sniffMediaFromBytes(webp, "audio")).toBeNull();
  });

  it("differentiates ISO BMFF ftyp video, audio (M4A / Safari audio/mp4), and image (avif/heic/mif1) brands", () => {
    const mp4Video = makeFtypBox("mp42", ["isom"]);
    const movVideo = makeFtypBox("qt  ");
    const m4aAudio = makeFtypBox("M4A ", ["mp42", "isom"]);
    const safariAudio = makeFtypBox("mp42", ["isom"]);
    const avifImage = makeFtypBox("avif", ["mif1"]);
    const heicImage = makeFtypBox("heic", ["mif1"]);

    expect(sniffMediaFromBytes(mp4Video, "video")).toBe("video/mp4");
    expect(sniffMediaFromBytes(mp4Video, "image")).toBeNull();
    expect(sniffMediaFromBytes(movVideo, "video")).toBe("video/quicktime");

    expect(sniffMediaFromBytes(m4aAudio, "audio")).toBe("audio/mp4");
    expect(sniffMediaFromBytes(m4aAudio, "video")).toBeNull();

    // Safari MediaRecorder produces audio/mp4 with mp42/isom
    expect(sniffMediaFromBytes(safariAudio, "audio", "audio/mp4")).toBe("audio/mp4");
    expect(sniffMediaFromBytes(safariAudio, "audio", "video/mp4")).toBeNull();

    expect(sniffMediaFromBytes(avifImage, "image")).toBe("image/avif");
    expect(sniffMediaFromBytes(avifImage, "video")).toBeNull();
    expect(sniffMediaFromBytes(heicImage, "image")).toBe("image/heic");
    expect(sniffMediaFromBytes(heicImage, "audio")).toBeNull();
  });

  it("recognizes WebM, Ogg, WAV, FLAC, ID3 MP3, and headerless MP3 (FF FB / FF F3 / FF F2)", async () => {
    expect(sniffMediaFromBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), "video")).toBe("video/webm");
    expect(sniffMediaFromBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), "audio", "audio/webm")).toBe("audio/webm");
    expect(sniffMediaFromBytes(new Uint8Array([0x4f, 0x67, 0x67, 0x53]), "audio")).toBe("audio/ogg");
    expect(sniffMediaFromBytes(new Uint8Array([0x49, 0x44, 0x33, 0x03]), "audio")).toBe("audio/mpeg");
    expect(sniffMediaFromBytes(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), "audio")).toBe("audio/mpeg");
    expect(sniffMediaFromBytes(new Uint8Array([0xff, 0xf3, 0x80, 0x00]), "audio")).toBe("audio/mpeg");
    expect(sniffMediaFromBytes(new Uint8Array([0xff, 0xf2, 0x80, 0x00]), "audio")).toBe("audio/mpeg");

    const corrupt = new Blob(["not actually a video"], { type: "video/mp4" });
    await expect(validateMediaMagicBytes(corrupt, "video")).rejects.toThrow(/valid video file/i);
  });
});

describe("SHA-256 hashing & pure-JS fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pure-JS SHA-256 fallback matches Node crypto digest across non-trivial payloads", async () => {
    const payload = new Uint8Array(130_000);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 31) & 0xff;
    const expected = createHash("sha256").update(payload).digest("hex");

    expect(sha256HexSync(payload)).toBe(expected);

    // Force crypto.subtle unavailable (simulates non-HTTPS LAN mobile testing)
    vi.stubGlobal("crypto", {});
    const blob = new Blob([payload], { type: "application/octet-stream" });
    expect(await computeBlobSha256(blob)).toBe(expected);
  });
});

describe("storage quota pre-check, normalization, deduplication, and Safari fallback", () => {
  beforeEach(() => {
    resetDbConnection();
  });

  afterEach(() => {
    resetDbConnection();
    vi.unstubAllGlobals();
  });

  it("rejects before writing when storage quota estimate is insufficient", async () => {
    vi.stubGlobal("navigator", {
      storage: {
        estimate: async () => ({ quota: 10 * 1024 * 1024, usage: 9 * 1024 * 1024 }),
      },
    });
    await expect(checkStorageQuota(5 * 1024 * 1024)).rejects.toThrow(/Not enough storage/i);
  });

  it("normalizes File to plain Blob, deduplicates identical blobs, and enforces MAX_AUDIO_BYTES", async () => {
    const stores = installFakeIndexedDb();
    vi.stubGlobal("navigator", {
      storage: { estimate: async () => ({ quota: 500 * 1024 * 1024, usage: 0 }) },
    });

    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00]);
    const file = new File([mp3Bytes], "memo.mp3", { type: "audio/mpeg" });
    const ref1 = await storeMediaBlob(file, "audio");
    const ref2 = await storeMediaBlob(new Blob([mp3Bytes], { type: "audio/mpeg" }), "audio");

    expect(ref1).toMatch(/^media:[0-9a-f]{64}$/);
    expect(ref1).toBe(ref2);
    expect(stores.get(MEDIA_STORE)?.size).toBe(1);

    const record = await idbGetMedia(ref1.slice("media:".length));
    expect(record?.blob).toBeInstanceOf(Blob);
    expect(record?.blob instanceof File).toBe(false);
    expect(normalizeToPlainBlob(file, "audio/mpeg") instanceof File).toBe(false);

    const oversized = { size: MAX_AUDIO_BYTES + 1 } as Blob;
    await expect(storeMediaBlob(oversized, "audio")).rejects.toThrow(/too large/i);
  });

  it("falls back gracefully on Safari Private Browsing IDB Blob rejection for small files and rejects large ones", async () => {
    const cloneErr = new Error("Blob could not be cloned");
    cloneErr.name = "DataCloneError";
    installFakeIndexedDb({ failPut: cloneErr });
    vi.stubGlobal("navigator", {
      storage: { estimate: async () => ({ quota: 500 * 1024 * 1024, usage: 0 }) },
    });
    // Node's FileReader fallback via minimal stub if needed
    vi.stubGlobal("FileReader", class {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(blob: Blob) {
        blob.arrayBuffer().then((buf) => {
          const b64 = Buffer.from(buf).toString("base64");
          this.result = `data:${blob.type || "application/octet-stream"};base64,${b64}`;
          this.onload?.();
        });
      }
    });

    const smallPng = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
    const url = await storeMediaBlob(smallPng, "image");
    expect(url.startsWith("data:image/png;base64,")).toBe(true);

    const largeBytes = new Uint8Array(5 * 1024 * 1024);
    largeBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const largePng = new Blob([largeBytes], { type: "image/png" });
    await expect(storeMediaBlob(largePng, "image")).rejects.toThrow(/rejected saving large media/i);
  });
});

describe("ObjectURL refcounting & 2000ms deferred revocation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetDbConnection();
    clearMediaUrlCache();
  });

  afterEach(() => {
    clearMediaUrlCache();
    resetDbConnection();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("defers URL.revokeObjectURL by 2000ms and cancels revocation on StrictMode remount", async () => {
    const stores = installFakeIndexedDb();
    vi.stubGlobal("navigator", {
      storage: { estimate: async () => ({ quota: 500 * 1024 * 1024, usage: 0 }) },
    });
    let seq = 0;
    const createSpy = vi.fn(() => `blob:test-${++seq}`);
    const revokeSpy = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: createSpy, revokeObjectURL: revokeSpy });

    const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
    const ref = await storeMediaBlob(png, "image");
    expect(stores.get(MEDIA_STORE)?.size).toBe(1);

    // Mount -> Unmount (StrictMode) -> immediate Remount
    const u1 = await resolveMediaUrl(ref);
    expect(u1).toBe("blob:test-1");
    releaseMediaUrl(ref);
    expect(revokeSpy).not.toHaveBeenCalled();

    // Advance less than 2000ms and remount
    vi.advanceTimersByTime(500);
    const u2 = await resolveMediaUrl(ref);
    expect(u2).toBe("blob:test-1");
    expect(createSpy).toHaveBeenCalledTimes(1);

    // Advance past 2000ms: must NOT be revoked because refcount is 1
    vi.advanceTimersByTime(OBJECT_URL_REVOKE_DELAY_MS + 500);
    expect(revokeSpy).not.toHaveBeenCalled();

    // Final unmount: revoked after 2000ms
    releaseMediaUrl(ref);
    vi.advanceTimersByTime(OBJECT_URL_REVOKE_DELAY_MS - 1);
    expect(revokeSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(revokeSpy).toHaveBeenCalledWith("blob:test-1");
  });

  it("decodes data URLs cleanly via dataUrlToBlob", async () => {
    const blob = dataUrlToBlob("data:audio/webm;base64,SGVsbG8=");
    expect(blob.type).toBe("audio/webm");
    expect(await blob.text()).toBe("Hello");
  });
});
