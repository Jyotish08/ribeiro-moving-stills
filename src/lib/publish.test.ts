import { describe, expect, it } from "vitest";
import { artworks, type Artwork } from "@/data/artworks";
import { assertPublishableArtwork, sanitizeArtworkForShowcase } from "./publish";

describe("selective cloud publish", () => {
  it("rejects Dormant Sparks from publishing", () => {
    const spark: Artwork = { ...artworks[0], status: "spark" };
    expect(() => assertPublishableArtwork(spark)).toThrow(/Dormant Sparks/i);
  });

  it("strips raw video URLs and keeps only cover thumbnail + optional external URL", () => {
    const videoPiece = artworks.find((a) => a.mediaPreview.kind === "video")!;
    const payload = sanitizeArtworkForShowcase(videoPiece, {
      coverUrl: "https://example.supabase.co/storage/v1/object/public/showcase-media/u/p/cover.jpg",
      audioUrl: "https://example.supabase.co/storage/v1/object/public/showcase-media/u/p/memo.webm",
      externalVideoUrl: "https://vimeo.com/123456",
      blindReveal: true,
    });

    expect(payload.artwork.mediaPreview.kind).toBe("image");
    if (payload.artwork.mediaPreview.kind === "image") {
      expect(payload.artwork.mediaPreview.src).toBe(
        "https://example.supabase.co/storage/v1/object/public/showcase-media/u/p/cover.jpg",
      );
    }
    expect(payload.externalVideoUrl).toBe("https://vimeo.com/123456");
    expect(payload.artwork.blindRevealDefault).toBe(true);
    expect(JSON.stringify(payload)).not.toContain("/video/tidal-memory.mp4");
  });
});
