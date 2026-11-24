import { describe, expect, it } from "vitest";
import { artworks } from "./artworks";
import { filterArtworks, filterOptions, playableQueue } from "./filters";
import { normalizeLiveUrl } from "@/lib/media";

describe("filters", () => {
  it("All (no filter) shows every piece", () => {
    expect(filterArtworks(artworks, null)).toHaveLength(5);
  });

  it("filters by medium", () => {
    const ids = filterArtworks(artworks, { dimension: "medium", value: "traditional-digital" }).map((a) => a.id);
    expect(ids.sort()).toEqual(["arcana-small-hours", "chromatic-burst"]);
  });

  it("filters by era and by feeling", () => {
    expect(filterArtworks(artworks, { dimension: "era", value: "Exam Week" }).map((a) => a.id)).toEqual(["arcana-small-hours"]);
    expect(filterArtworks(artworks, { dimension: "emotion", value: "Hyped" }).map((a) => a.id)).toEqual(["moodboard-os"]);
  });

  it("only offers values that exist", () => {
    expect(filterOptions(artworks, "medium").map((o) => o.value)).toEqual(["ai-image", "ai-video", "traditional-digital", "web-ui"]);
    expect(filterOptions(artworks, "era")).toHaveLength(5);
  });
});

describe("play memos in view", () => {
  it("skips pieces without a memo", () => {
    const queue = playableQueue(filterArtworks(artworks, { dimension: "medium", value: "traditional-digital" }));
    expect(queue.map((a) => a.id)).toEqual(["arcana-small-hours"]);
  });
});

describe("live URL", () => {
  it("adds https:// when missing and rejects non-web addresses", () => {
    expect(normalizeLiveUrl("my-site.com")).toBe("https://my-site.com/");
    expect(normalizeLiveUrl("https://x.dev/work")).toBe("https://x.dev/work");
    expect(normalizeLiveUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeLiveUrl("hello")).toBeNull();
    expect(normalizeLiveUrl("  ")).toBeNull();
  });
});
