import type { Artwork, MediaPreview, RevisitMemo, StoryBlock, VoicePin } from "@/data/artworks";
import { resolveRoomArtworks, type Room } from "@/data/rooms";
import { slugify } from "@/data/artworkStore";
import { resolveMediaBlob, validateMediaMagicBytes } from "./media";
import { supabase } from "./supabase";

const BUCKET = "showcase-media";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_AUDIO_MIMES = new Set(["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg"]);

export interface PublishedArtworkPayload {
  artwork: Artwork;
  externalVideoUrl?: string;
}

export interface PublishedRoomPayload {
  room: Room;
  pieces: PublishedArtworkPayload[];
}

export interface PublishedArtworkRecord {
  id: string;
  slug: string;
  payload_json: PublishedArtworkPayload;
  is_public: boolean;
  blind_reveal: boolean;
  published_at: string;
}

export interface PublishedRoomRecord {
  id: string;
  slug: string;
  payload_json: PublishedRoomPayload;
  is_public: boolean;
  published_at: string;
}

/** Pure guard: Dormant Sparks never leave the local Studio. */
export function assertPublishableArtwork(artwork: Artwork): void {
  if (artwork.status === "spark") {
    throw new Error("Dormant Sparks stay private in your local Studio and cannot be published.");
  }
}

/** Pure sanitizer: strips any raw video file / blob URL and replaces media with showcase URLs. */
export function sanitizeArtworkForShowcase(
  artwork: Artwork,
  resolved: {
    coverUrl: string;
    audioUrl: string | null;
    revisitUrls?: Record<string, string>;
    pinUrls?: Record<string, string>;
    storyBlocks?: StoryBlock[];
    externalVideoUrl?: string;
    blindReveal?: boolean;
  },
): PublishedArtworkPayload {
  assertPublishableArtwork(artwork);

  let mediaPreview: MediaPreview;
  if (artwork.mediaPreview.kind === "video") {
    // Strict no-cloud-video rule: publish only the cover thumbnail image.
    mediaPreview = {
      kind: "image",
      src: resolved.coverUrl,
      alt: artwork.mediaPreview.alt,
    };
  } else if (artwork.mediaPreview.kind === "image") {
    mediaPreview = {
      ...artwork.mediaPreview,
      src: resolved.coverUrl,
    };
  } else {
    mediaPreview = {
      ...artwork.mediaPreview,
      poster: resolved.coverUrl,
    };
  }

  const revisitMemos: RevisitMemo[] | undefined = artwork.revisitMemos?.map((r) => ({
    ...r,
    audioUrl: resolved.revisitUrls?.[r.id] ?? r.audioUrl,
  }));

  const voicePins: VoicePin[] | undefined = artwork.voicePins?.map((p) => ({
    ...p,
    audioUrl: resolved.pinUrls?.[p.id] ?? p.audioUrl,
  }));

  const storyBlocks = resolved.storyBlocks ?? artwork.storyBlocks;

  const sanitized: Artwork = {
    ...artwork,
    mediaPreview,
    audioUrl: resolved.audioUrl,
    ...(revisitMemos ? { revisitMemos } : {}),
    ...(voicePins ? { voicePins } : {}),
    ...(storyBlocks ? { storyBlocks } : {}),
    ...(resolved.blindReveal !== undefined ? { blindRevealDefault: resolved.blindReveal } : {}),
  };

  return {
    artwork: sanitized,
    ...(resolved.externalVideoUrl?.trim() ? { externalVideoUrl: resolved.externalVideoUrl.trim() } : {}),
  };
}

function extForMime(mime: string, fallback: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime === "image/avif") return "avif";
  if (mime === "image/heic") return "heic";
  if (mime === "audio/webm") return "webm";
  if (mime === "audio/mp4") return "mp4";
  if (mime === "audio/ogg") return "ogg";
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/wav") return "wav";
  return fallback;
}

function sanitizeStorageSegment(segment: string): string {
  const cleaned = segment.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/\.+/g, ".").replace(/^\.+|\.+$/g, "");
  return cleaned || "asset";
}

async function uploadShowcaseAsset(
  userId: string,
  folder: string,
  name: string,
  src: string,
  kind: "image" | "audio",
): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured.");
  if (src.startsWith("https://") && src.includes(`/storage/v1/object/public/${BUCKET}/`)) {
    return src;
  }

  const blob = await resolveMediaBlob(src);
  const rawMime = blob.type.split(";")[0].trim().toLowerCase();
  const safeFolder = sanitizeStorageSegment(folder);
  const safeName = sanitizeStorageSegment(name);

  if (kind === "image") {
    if (rawMime.startsWith("video/")) {
      throw new Error("Videos cannot be uploaded to Showcase Storage.");
    }
    const isSvg = rawMime === "image/svg+xml" || src.endsWith(".svg");
    const detectedMime = isSvg ? "image/svg+xml" : await validateMediaMagicBytes(blob, "image");
    const mime = ALLOWED_IMAGE_MIMES.has(detectedMime) ? detectedMime : detectedMime;
    const ext = isSvg ? "svg" : extForMime(mime, "jpg");
    const path = `${userId}/${safeFolder}/${safeName}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
      contentType: mime,
      upsert: true,
    });
    if (error) throw error;
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  } else {
    if (rawMime.startsWith("video/")) {
      throw new Error("Videos cannot be uploaded to Showcase Storage.");
    }
    const detectedMime = await validateMediaMagicBytes(blob, "audio");
    const mime = ALLOWED_AUDIO_MIMES.has(detectedMime) ? detectedMime : detectedMime;
    const path = `${userId}/${safeFolder}/${safeName}.${extForMime(mime, "webm")}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
      contentType: mime,
      upsert: true,
    });
    if (error) throw error;
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
}

async function requireUserId(): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Sign in first to publish to the Showcase.");
  return data.user.id;
}

export async function publishArtwork(
  artwork: Artwork,
  options: { blindReveal?: boolean; externalVideoUrl?: string } = {},
): Promise<PublishedArtworkRecord> {
  assertPublishableArtwork(artwork);
  const userId = await requireUserId();
  if (!supabase) throw new Error("Supabase is not configured.");

  const coverSrc =
    artwork.mediaPreview.kind === "image" ? artwork.mediaPreview.src : artwork.mediaPreview.poster;
  const coverUrl = await uploadShowcaseAsset(userId, artwork.id, "cover", coverSrc, "image");

  const audioUrl = artwork.audioUrl
    ? await uploadShowcaseAsset(userId, artwork.id, "original-memo", artwork.audioUrl, "audio")
    : null;

  const revisitUrls: Record<string, string> = {};
  if (artwork.revisitMemos?.length) {
    for (const r of artwork.revisitMemos) {
      revisitUrls[r.id] = await uploadShowcaseAsset(userId, artwork.id, `revisit-${r.id}`, r.audioUrl, "audio");
    }
  }

  const pinUrls: Record<string, string> = {};
  if (artwork.voicePins?.length) {
    for (const p of artwork.voicePins) {
      pinUrls[p.id] = await uploadShowcaseAsset(userId, artwork.id, `pin-${p.id}`, p.audioUrl, "audio");
    }
  }

  let storyBlocks: StoryBlock[] | undefined;
  if (artwork.storyBlocks?.length) {
    storyBlocks = [];
    for (const block of artwork.storyBlocks) {
      if (block.type === "media-stack" || block.type === "media-strip") {
        const items = [];
        for (const item of block.items) {
          const uploadedSrc = await uploadShowcaseAsset(userId, artwork.id, `story-${item.id}`, item.src, "image");
          items.push({ ...item, src: uploadedSrc });
        }
        storyBlocks.push({ ...block, items });
      } else if (block.type === "audio") {
        const uploadedAudio = await uploadShowcaseAsset(userId, artwork.id, `story-audio-${block.id}`, block.audioUrl, "audio");
        storyBlocks.push({ ...block, audioUrl: uploadedAudio });
      } else {
        storyBlocks.push(block);
      }
    }
  }

  const payload = sanitizeArtworkForShowcase(artwork, {
    coverUrl,
    audioUrl,
    revisitUrls,
    pinUrls,
    storyBlocks,
    externalVideoUrl: options.externalVideoUrl,
    blindReveal: options.blindReveal,
  });

  const slug = slugify(artwork.title) || artwork.id;
  const record = {
    id: artwork.id,
    user_id: userId,
    slug,
    payload_json: payload,
    is_public: true,
    blind_reveal: Boolean(options.blindReveal),
    published_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("published_artworks")
    .upsert(record, { onConflict: "id" })
    .select("*")
    .single();
  if (error) throw error;
  return data as PublishedArtworkRecord;
}

export async function unpublishArtwork(artworkId: string): Promise<void> {
  await requireUserId();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("published_artworks").delete().eq("id", artworkId);
  if (error) throw error;
}

export async function getPublishedArtworkStatus(
  artworkId: string,
): Promise<{ slug: string; blind_reveal: boolean; externalVideoUrl?: string } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("published_artworks")
    .select("slug, blind_reveal, payload_json")
    .eq("id", artworkId)
    .maybeSingle();
  if (error || !data) return null;
  const payload = data.payload_json as PublishedArtworkPayload | undefined;
  return {
    slug: data.slug as string,
    blind_reveal: Boolean(data.blind_reveal),
    externalVideoUrl: payload?.externalVideoUrl,
  };
}

export async function fetchPublicArtwork(slug: string): Promise<PublishedArtworkRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("published_artworks")
    .select("id, slug, payload_json, is_public, blind_reveal, published_at")
    .eq("slug", slug)
    .eq("is_public", true)
    .maybeSingle();
  if (error || !data) return null;
  return data as PublishedArtworkRecord;
}

export async function fetchPublicArtworksList(): Promise<PublishedArtworkRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("published_artworks")
    .select("id, slug, payload_json, is_public, blind_reveal, published_at")
    .eq("is_public", true)
    .order("published_at", { ascending: false })
    .limit(48);
  if (error || !data) return [];
  return data as PublishedArtworkRecord[];
}

export async function publishRoom(room: Room, allArtworks: Artwork[]): Promise<PublishedRoomRecord> {
  const userId = await requireUserId();
  if (!supabase) throw new Error("Supabase is not configured.");

  const curated = resolveRoomArtworks(room, allArtworks).filter((a) => a.status !== "spark");
  if (curated.length === 0) {
    throw new Error("Select at least one finished piece (non-Spark) to publish this room.");
  }

  const pieces: PublishedArtworkPayload[] = [];
  for (const piece of curated) {
    const published = await publishArtwork(piece, { blindReveal: room.blindMode });
    pieces.push(published.payload_json);
  }

  const introAudioUrl = room.introAudioUrl
    ? await uploadShowcaseAsset(userId, `room-${room.id}`, "intro", room.introAudioUrl, "audio")
    : undefined;

  const payload: PublishedRoomPayload = {
    room: {
      ...room,
      ...(introAudioUrl ? { introAudioUrl } : {}),
    },
    pieces,
  };

  const record = {
    id: room.id,
    user_id: userId,
    slug: room.slug,
    payload_json: payload,
    is_public: true,
    published_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("published_rooms")
    .upsert(record, { onConflict: "id" })
    .select("*")
    .single();
  if (error) throw error;
  return data as PublishedRoomRecord;
}

export async function unpublishRoom(roomId: string): Promise<void> {
  await requireUserId();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("published_rooms").delete().eq("id", roomId);
  if (error) throw error;
}

export async function getPublishedRoomSlugs(): Promise<Record<string, string>> {
  if (!supabase) return {};
  const { data, error } = await supabase.from("published_rooms").select("id, slug");
  if (error || !data) return {};
  const map: Record<string, string> = {};
  for (const row of data) {
    map[row.id as string] = row.slug as string;
  }
  return map;
}

export async function fetchPublicRoom(slug: string): Promise<PublishedRoomRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("published_rooms")
    .select("id, slug, payload_json, is_public, published_at")
    .eq("slug", slug)
    .eq("is_public", true)
    .maybeSingle();
  if (error || !data) return null;
  return data as PublishedRoomRecord;
}
