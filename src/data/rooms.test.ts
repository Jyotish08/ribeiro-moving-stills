import { describe, expect, it } from "vitest";
import { artworks } from "./artworks";
import { canCreateRoom, moveArtworkId, reorderArtworkIds, resolveRoomArtworks } from "./rooms";

describe("room ordering", () => {
  it("reorders artworkIds without mutating the original array", () => {
    const original = ["a", "b", "c", "d"];
    expect(reorderArtworkIds(original, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(reorderArtworkIds(original, 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(original).toEqual(["a", "b", "c", "d"]);
  });

  it("ignores out-of-bounds or no-op reorder indices", () => {
    expect(reorderArtworkIds(["a", "b"], -1, 1)).toEqual(["a", "b"]);
    expect(reorderArtworkIds(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(reorderArtworkIds(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });

  it("moves an artwork id up or down by one slot", () => {
    expect(moveArtworkId(["a", "b", "c"], "b", "up")).toEqual(["b", "a", "c"]);
    expect(moveArtworkId(["a", "b", "c"], "b", "down")).toEqual(["a", "c", "b"]);
    expect(moveArtworkId(["a", "b", "c"], "a", "up")).toEqual(["a", "b", "c"]);
    expect(moveArtworkId(["a", "b", "c"], "c", "down")).toEqual(["a", "b", "c"]);
  });

  it("resolves artworks in exact room order and skips missing ids", () => {
    const ids = [artworks[2].id, "missing-id", artworks[0].id, artworks[1].id];
    const resolved = resolveRoomArtworks({ artworkIds: ids }, artworks);
    expect(resolved.map((a) => a.id)).toEqual([artworks[2].id, artworks[0].id, artworks[1].id]);
  });

  it("validates 3 to 5 pieces and non-empty title", () => {
    expect(canCreateRoom({ title: "Night Study", artworkIds: ["a", "b"] })).toBe(false);
    expect(canCreateRoom({ title: "Night Study", artworkIds: ["a", "b", "c"] })).toBe(true);
    expect(canCreateRoom({ title: "Night Study", artworkIds: ["a", "b", "c", "d", "e"] })).toBe(true);
    expect(canCreateRoom({ title: "Night Study", artworkIds: ["a", "b", "c", "d", "e", "f"] })).toBe(false);
    expect(canCreateRoom({ title: "   ", artworkIds: ["a", "b", "c"] })).toBe(false);
  });
});
