import { useEffect, useState } from "react";
import { checkStorageQuota, idbGetMedia, idbPutMedia, isIndexedDBAvailable, normalizeToPlainBlob, StorageQuotaError } from "./db";

/** Helpers for validating, hashing, storing, and resolving local media Blobs. */

export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const PRIVATE_FALLBACK_MAX_BYTES = 4 * 1024 * 1024;

export const MEDIA_REF_PREFIX = "media:";
export const OBJECT_URL_REVOKE_DELAY_MS = 2000;

export type MediaKind = "image" | "video" | "audio";

export function isMediaRef(src: string | null | undefined): src is string {
  return typeof src === "string" && src.startsWith(MEDIA_REF_PREFIX) && src.length > MEDIA_REF_PREFIX.length;
}

export function mediaHashFromRef(ref: string): string {
  return ref.slice(MEDIA_REF_PREFIX.length);
}

export function makeMediaRef(hash: string): string {
  return `${MEDIA_REF_PREFIX}${hash}`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read media blob."));
    reader.readAsDataURL(blob);
  });
}

/** Decode a base64 or URI-encoded data: URL directly into a plain Blob without fetch(). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || comma === -1) {
    throw new Error("Invalid data URL.");
  }
  const header = dataUrl.slice(5, comma);
  const body = dataUrl.slice(comma + 1);
  const isBase64 = header.endsWith(";base64") || header === "base64";
  const mime = (isBase64 ? header.slice(0, -7) : header).split(";")[0].trim() || "application/octet-stream";

  if (!isBase64) {
    const decoded = decodeURIComponent(body);
    const bytes = new TextEncoder().encode(decoded);
    return new Blob([bytes], { type: mime });
  }

  const binary = atob(body.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

// ---------- Pure-JS SHA-256 fallback (for non-HTTPS contexts lacking crypto.subtle) ----------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

class PureSha256 {
  private h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  private w = new Uint32Array(64);
  private block = new Uint8Array(64);
  private blockLen = 0;
  private totalBytes = 0;

  private compress(chunk: Uint8Array, offset: number) {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = ((chunk[j] << 24) | (chunk[j + 1] << 16) | (chunk[j + 2] << 8) | chunk[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = this.h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    this.h[0] = (this.h[0] + a) >>> 0;
    this.h[1] = (this.h[1] + b) >>> 0;
    this.h[2] = (this.h[2] + c) >>> 0;
    this.h[3] = (this.h[3] + d) >>> 0;
    this.h[4] = (this.h[4] + e) >>> 0;
    this.h[5] = (this.h[5] + f) >>> 0;
    this.h[6] = (this.h[6] + g) >>> 0;
    this.h[7] = (this.h[7] + h) >>> 0;
  }

  update(data: Uint8Array) {
    this.totalBytes += data.length;
    let pos = 0;
    if (this.blockLen > 0) {
      const take = Math.min(64 - this.blockLen, data.length);
      this.block.set(data.subarray(0, take), this.blockLen);
      this.blockLen += take;
      pos += take;
      if (this.blockLen === 64) {
        this.compress(this.block, 0);
        this.blockLen = 0;
      }
    }
    while (pos + 64 <= data.length) {
      this.compress(data, pos);
      pos += 64;
    }
    if (pos < data.length) {
      this.block.set(data.subarray(pos), 0);
      this.blockLen = data.length - pos;
    }
  }

  hex(): string {
    this.block[this.blockLen++] = 0x80;
    if (this.blockLen > 56) {
      this.block.fill(0, this.blockLen, 64);
      this.compress(this.block, 0);
      this.blockLen = 0;
    }
    this.block.fill(0, this.blockLen, 56);
    const bitLenHi = Math.floor((this.totalBytes * 8) / 0x100000000);
    const bitLenLo = (this.totalBytes * 8) >>> 0;
    const view = new DataView(this.block.buffer);
    view.setUint32(56, bitLenHi, false);
    view.setUint32(60, bitLenLo, false);
    this.compress(this.block, 0);

    let out = "";
    for (let i = 0; i < 8; i++) {
      out += this.h[i].toString(16).padStart(8, "0");
    }
    return out;
  }
}

export function sha256HexSync(bytes: Uint8Array): string {
  const hasher = new PureSha256();
  hasher.update(bytes);
  return hasher.hex();
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
    const buffer = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    const bytes = new Uint8Array(digest);
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
  }

  // Fallback for insecure/non-HTTPS contexts (e.g. LAN mobile testing)
  const hasher = new PureSha256();
  const chunkSize = 256 * 1024;
  for (let offset = 0; offset < blob.size; offset += chunkSize) {
    const slice = blob.slice(offset, Math.min(blob.size, offset + chunkSize));
    const chunk = new Uint8Array(await slice.arrayBuffer());
    hasher.update(chunk);
  }
  return hasher.hex();
}

// ---------- Magic-byte MIME sniffing & validation ----------

function ascii4(bytes: Uint8Array, offset: number): string {
  if (offset + 4 > bytes.length) return "";
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

const IMAGE_FTYP_BRANDS = new Set(["avif", "avis", "heic", "heix", "hevc", "hevx", "mif1", "msf1"]);
const VIDEO_ONLY_FTYP_BRANDS = new Set(["qt  ", "M4V "]);
const GENERIC_MP4_FTYP_BRANDS = new Set(["mp41", "mp42", "isom", "iso2", "iso5", "iso6", "avc1", "hvc1", "mp4v"]);

export function sniffMediaFromBytes(
  bytes: Uint8Array,
  expectedKind: MediaKind,
  declaredMime = "",
): string | null {
  if (bytes.length < 4) return null;
  const declared = declaredMime.split(";")[0].trim().toLowerCase();

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return expectedKind === "image" ? "image/jpeg" : null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return expectedKind === "image" ? "image/png" : null;
  }
  // GIF: GIF87a / GIF89a
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return expectedKind === "image" ? "image/gif" : null;
  }
  // RIFF container: WEBP (image) or WAVE (audio)
  if (bytes.length >= 12 && ascii4(bytes, 0) === "RIFF") {
    const form = ascii4(bytes, 8);
    if (form === "WEBP") return expectedKind === "image" ? "image/webp" : null;
    if (form === "WAVE") return expectedKind === "audio" ? "audio/wav" : null;
    return null;
  }
  // ISO BMFF (`ftyp` at offset 4)
  if (bytes.length >= 12 && ascii4(bytes, 4) === "ftyp") {
    const boxSize = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const scanEnd = Math.min(bytes.length, boxSize >= 12 ? boxSize : bytes.length);
    const major = ascii4(bytes, 8);
    const brands = [major];
    for (let off = 16; off + 4 <= scanEnd; off += 4) {
      brands.push(ascii4(bytes, off));
    }

    const hasImageBrand = brands.some((b) => IMAGE_FTYP_BRANDS.has(b));
    if (hasImageBrand) {
      if (expectedKind !== "image") return null;
      return brands.includes("avif") || brands.includes("avis") ? "image/avif" : "image/heic";
    }

    if (expectedKind === "image") return null;

    const isM4A = major === "M4A " || (brands.includes("M4A ") && !brands.some((b) => VIDEO_ONLY_FTYP_BRANDS.has(b)));
    if (isM4A) {
      return expectedKind === "audio" ? "audio/mp4" : null;
    }

    if (brands.some((b) => VIDEO_ONLY_FTYP_BRANDS.has(b))) {
      if (expectedKind !== "video") return null;
      return major === "qt  " ? "video/quicktime" : "video/mp4";
    }

    if (brands.some((b) => GENERIC_MP4_FTYP_BRANDS.has(b))) {
      if (expectedKind === "video") return "video/mp4";
      // Safari MediaRecorder audio/mp4 or .m4a using mp42/isom brands; reject if explicitly declared as video/*
      if (expectedKind === "audio" && !declared.startsWith("video/")) {
        return "audio/mp4";
      }
      return null;
    }

    return null;
  }
  // EBML (WebM / Matroska): 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    if (expectedKind === "video") return "video/webm";
    if (expectedKind === "audio" && !declared.startsWith("video/")) return "audio/webm";
    return null;
  }
  // Ogg: OggS
  if (ascii4(bytes, 0) === "OggS") {
    return expectedKind === "audio" ? "audio/ogg" : null;
  }
  // FLAC: fLaC
  if (ascii4(bytes, 0) === "fLaC") {
    return expectedKind === "audio" ? "audio/flac" : null;
  }
  // MP3 with ID3v2 header
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return expectedKind === "audio" ? "audio/mpeg" : null;
  }
  // Headerless MP3 MPEG frame sync (FF FB, FF F3, FF F2, FF FA)
  if (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2 || bytes[1] === 0xfa)) {
    return expectedKind === "audio" ? "audio/mpeg" : null;
  }
  // ADTS AAC frame sync (FF F1 / FF F9)
  if (bytes[0] === 0xff && (bytes[1] === 0xf1 || bytes[1] === 0xf9)) {
    return expectedKind === "audio" ? "audio/aac" : null;
  }

  return null;
}

export async function validateMediaMagicBytes(blob: Blob, expectedKind: MediaKind): Promise<string> {
  if (blob.size === 0) {
    throw new Error("The selected media file is empty.");
  }
  const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
  const detected = sniffMediaFromBytes(head, expectedKind, blob.type);
  if (!detected) {
    const label = expectedKind === "image" ? "image" : expectedKind === "video" ? "video" : "audio";
    throw new Error(`This file doesn't appear to be a valid ${label} file.`);
  }
  return detected;
}

/** Detect whether a File is a valid image or video using magic bytes (not file extension). */
export async function detectVisualMediaKind(blob: Blob): Promise<"image" | "video"> {
  if (blob.size === 0) {
    throw new Error("The selected media file is empty.");
  }
  const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
  if (sniffMediaFromBytes(head, "image", blob.type)) return "image";
  if (sniffMediaFromBytes(head, "video", blob.type)) return "video";
  throw new Error("Please choose a valid image or video file.");
}

function maxBytesForKind(kind: MediaKind): number {
  if (kind === "video") return MAX_VIDEO_BYTES;
  if (kind === "audio") return MAX_AUDIO_BYTES;
  return MAX_IMAGE_BYTES;
}

/**
 * Validate magic bytes + size + storage quota, normalize to a plain Blob,
 * deduplicate by SHA-256 in the IndexedDB "media" store, and return a `media:<sha256>` ref.
 */
export async function storeMediaBlob(blob: Blob, expectedKind: MediaKind): Promise<string> {
  const maxBytes = maxBytesForKind(expectedKind);
  if (blob.size > maxBytes) {
    throw new Error(`File is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`);
  }

  const mimeType = await validateMediaMagicBytes(blob, expectedKind);
  const plainBlob = normalizeToPlainBlob(blob, mimeType);

  await checkStorageQuota(plainBlob.size);

  if (isIndexedDBAvailable()) {
    const hash = await computeBlobSha256(plainBlob);
    try {
      await idbPutMedia(hash, { blob: plainBlob, mimeType, createdAt: Date.now() });
      return makeMediaRef(hash);
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (err instanceof StorageQuotaError || name === "QuotaExceededError") {
        throw err instanceof StorageQuotaError ? err : new StorageQuotaError();
      }
      // Safari Private Browsing or IDB Blob clone rejection fallback for small files
      if (plainBlob.size <= PRIVATE_FALLBACK_MAX_BYTES) {
        return blobToDataUrl(plainBlob);
      }
      throw new Error("This browser rejected saving large media offline (private browsing or storage restriction).");
    }
  }

  if (plainBlob.size <= PRIVATE_FALLBACK_MAX_BYTES) {
    return blobToDataUrl(plainBlob);
  }
  throw new StorageQuotaError();
}

// ---------- Managed ObjectURL Cache with 2000ms Deferred Revocation ----------

interface UrlCacheEntry {
  url: string;
  refCount: number;
  revokeTimer: ReturnType<typeof setTimeout> | null;
}

const urlCache = new Map<string, UrlCacheEntry>();
const pendingUrlLoads = new Map<string, Promise<string>>();

/** Resolve a `media:<sha256>` ref (or pass through normal URLs) to a playable/displayable URL. */
export async function resolveMediaUrl(src: string): Promise<string> {
  if (!isMediaRef(src)) return src;

  const existing = urlCache.get(src);
  if (existing) {
    if (existing.revokeTimer !== null) {
      clearTimeout(existing.revokeTimer);
      existing.revokeTimer = null;
    }
    existing.refCount += 1;
    return existing.url;
  }

  let loadPromise = pendingUrlLoads.get(src);
  if (!loadPromise) {
    loadPromise = (async () => {
      const record = await idbGetMedia(mediaHashFromRef(src));
      if (!record) {
        throw new Error("Media record missing from local storage.");
      }
      const plainBlob = normalizeToPlainBlob(record.blob, record.mimeType);
      const url = URL.createObjectURL(plainBlob);
      urlCache.set(src, { url, refCount: 0, revokeTimer: null });
      return url;
    })();
    pendingUrlLoads.set(src, loadPromise);
    loadPromise.finally(() => {
      pendingUrlLoads.delete(src);
    });
  }

  const url = await loadPromise;
  const entry = urlCache.get(src);
  if (entry) {
    if (entry.revokeTimer !== null) {
      clearTimeout(entry.revokeTimer);
      entry.revokeTimer = null;
    }
    entry.refCount += 1;
  }
  return url;
}

/** Decrement refcount and schedule ObjectURL revocation after 2000ms if still unused. */
export function releaseMediaUrl(src: string | null | undefined): void {
  if (!isMediaRef(src)) return;
  const entry = urlCache.get(src);
  if (!entry) return;
  entry.refCount = Math.max(0, entry.refCount - 1);
  if (entry.refCount === 0 && entry.revokeTimer === null) {
    entry.revokeTimer = setTimeout(() => {
      const current = urlCache.get(src);
      if (current && current.refCount === 0) {
        URL.revokeObjectURL(current.url);
        urlCache.delete(src);
      }
    }, OBJECT_URL_REVOKE_DELAY_MS);
  }
}

/** Immediately clear cached ObjectURLs (used in tests). */
export function clearMediaUrlCache(): void {
  for (const entry of urlCache.values()) {
    if (entry.revokeTimer !== null) clearTimeout(entry.revokeTimer);
    URL.revokeObjectURL(entry.url);
  }
  urlCache.clear();
  pendingUrlLoads.clear();
}

/** React hook that resolves `media:<sha256>` refs to ObjectURLs and safely releases them on unmount. */
export function useResolvedMediaUrl(src: string | null | undefined): string | undefined {
  const [resolved, setResolved] = useState<string | undefined>(() =>
    !src || isMediaRef(src) ? undefined : src,
  );

  useEffect(() => {
    if (!src) {
      setResolved(undefined);
      return;
    }
    if (!isMediaRef(src)) {
      setResolved(src);
      return;
    }
    let cancelled = false;
    let acquired = false;
    resolveMediaUrl(src)
      .then((url) => {
        if (cancelled) {
          releaseMediaUrl(src);
        } else {
          acquired = true;
          setResolved(url);
        }
      })
      .catch(() => {
        if (!cancelled) setResolved(undefined);
      });
    return () => {
      cancelled = true;
      if (acquired) {
        releaseMediaUrl(src);
      }
    };
  }, [src]);

  return resolved;
}

/** Read any stored ref (`media:<sha256>`, `data:`, or HTTP/asset URL) as a plain Blob. */
export async function resolveMediaBlob(src: string): Promise<Blob> {
  if (isMediaRef(src)) {
    const rec = await idbGetMedia(mediaHashFromRef(src));
    if (!rec) throw new Error("Local media file could not be found.");
    return normalizeToPlainBlob(rec.blob, rec.mimeType);
  }
  if (src.startsWith("data:")) {
    return dataUrlToBlob(src);
  }
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Could not read media (${res.status}).`);
  return res.blob();
}

// ---------- Image & Video Processing ----------

async function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (blob) return blob;
  return dataUrlToBlob(canvas.toDataURL("image/jpeg", quality));
}

/** Downscale an image file to a JPEG Blob after validating magic bytes. */
export async function imageFileToBlob(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`Images need to be under ${(MAX_IMAGE_BYTES / 1024 / 1024).toFixed(0)} MB.`);
  }
  await validateMediaMagicBytes(file, "image");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("This image couldn't be read."));
      el.src = url;
    });
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      throw new Error("This image appears corrupt (empty dimensions).");
    }
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not initialize image canvas.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvasToJpegBlob(canvas, quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Downscale an image file to a JPEG data URL (legacy helper). */
export async function imageFileToDataUrl(file: File, maxSide = 1600, quality = 0.82): Promise<string> {
  const blob = await imageFileToBlob(file, maxSide, quality);
  return blobToDataUrl(blob);
}

/** Downscale and store an image file in the content-addressed media store. */
export async function storeImageFile(file: File, maxSide = 1600, quality = 0.82): Promise<string> {
  const blob = await imageFileToBlob(file, maxSide, quality);
  return storeMediaBlob(blob, "image");
}

/** Grab an early frame of a video file as a JPEG Blob poster. */
export async function videoPosterBlob(file: File, maxSide = 1200): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("This video couldn't be read."));
    });
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    video.currentTime = Math.min(0.5, dur / 4);
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
      setTimeout(resolve, 1500);
    });
    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error("Could not decode a video frame.");
    }
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not initialize video poster canvas.");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvasToJpegBlob(canvas, 0.8);
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute("src");
    video.load();
  }
}

/** Grab an early frame of a video file as a JPEG poster data URL (legacy helper). */
export async function videoPosterDataUrl(file: File, maxSide = 1200): Promise<string> {
  const blob = await videoPosterBlob(file, maxSide);
  return blobToDataUrl(blob);
}

/** Validate, store a video file + poster in the content-addressed media store, returning refs. */
export async function storeVideoWithPoster(file: File): Promise<{ src: string; poster: string }> {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(`Videos need to be under ${(MAX_VIDEO_BYTES / 1024 / 1024).toFixed(0)} MB to save in the browser.`);
  }
  await validateMediaMagicBytes(file, "video");
  await checkStorageQuota(file.size);
  const posterBlob = await videoPosterBlob(file);
  await checkStorageQuota(file.size + posterBlob.size);
  const [src, poster] = await Promise.all([
    storeMediaBlob(file, "video"),
    storeMediaBlob(posterBlob, "image"),
  ]);
  return { src, poster };
}

/** Trigger a browser download from a Blob or string with safe ObjectURL revocation. */
export function downloadJsonFile(filename: string, content: Blob | string): void {
  const blob = typeof content === "string" ? new Blob([content], { type: "application/json" }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Turn what the creator typed into a full http(s) URL, or null if it isn't one. */
export function normalizeLiveUrl(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.toString();
  } catch {
    return null;
  }
}
