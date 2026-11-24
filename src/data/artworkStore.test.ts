import { describe, expect, it } from "vitest";
import { artworks } from "./artworks";
import { EMPTY_STATE, hasLocalChanges, mergeArtworks, slugify, type StoredState } from "./artworkStore";

const entry = {
  ...artworks[0],
  id: "new-piece",
  title: "New Piece",
  dateCreated: "2026-11-24",
  audioUrl: null,
};

describe("mergeArtworks", () => {
  it("keeps all 5 sample pieces when nothing was added", () => {
    expect(mergeArtworks(artworks, EMPTY_STATE)).toHaveLength(5);
  });

  it("puts a newly added piece at the top, alongside the samples", () => {
    const state: StoredState = { entries: [entry], memos: {} };
    const merged = mergeArtworks(artworks, state);
    expect(merged).toHaveLength(6);
    expect(merged[0].id).toBe("new-piece");
  });

  it("a memo recorded in the browser replaces the missing memo on that piece", () => {
    const state: StoredState = {
      entries: [],
      memos: {
        "chromatic-burst": {
          audioUrl: "data:audio/webm;base64,AAAA",
          audioMeta: { durationSeconds: 7, recordedAt: "2026-11-24T13:00:00Z" },
        },
      },
    };
    const piece = mergeArtworks(artworks, state).find((a) => a.id === "chromatic-burst")!;
    expect(piece.audioUrl).toBe("data:audio/webm;base64,AAAA");
    expect(piece.audioMeta.durationSeconds).toBe(7);
  });
});

describe("reset", () => {
  it("empty state means there is nothing to reset", () => {
    expect(hasLocalChanges(EMPTY_STATE)).toBe(false);
    expect(hasLocalChanges({ entries: [entry], memos: {} })).toBe(true);
  });
});

describe("slugify", () => {
  it("turns a title into a web address", () => {
    expect(slugify("Static Bloom #2!")).toBe("static-bloom-2");
    expect(slugify("!!!")).toBe("untitled");
  });
});
