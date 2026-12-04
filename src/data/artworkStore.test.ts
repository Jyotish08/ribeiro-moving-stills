import { describe, expect, it } from "vitest";
import { artworks } from "./artworks";
import {
  ArchiveError,
  EMPTY_STATE,
  OriginalMemoLockedError,
  buildArchive,
  canCreateEntry,
  hasLocalChanges,
  mergeArtworks,
  mergeImported,
  migrateLegacy,
  normalizeState,
  parseArchive,
  serializeArchiveToBlob,
  slugify,
  withOriginalMemo,
  withRevisitMemo,
  type StoredState,
} from "./artworkStore";
import { makeMediaRef } from "@/lib/media";
import type { RevisitMemo } from "./artworks";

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
    const state: StoredState = { entries: [entry], memos: {}, revisits: {} };
    const merged = mergeArtworks(artworks, state);
    expect(merged).toHaveLength(6);
    expect(merged[0].id).toBe("new-piece");
  });

  it("a memo recorded in the browser replaces the missing memo on that piece", () => {
    const state: StoredState = {
      entries: [],
      revisits: {},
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

describe("Spark and branch lifecycle", () => {
  const spark = { ...entry, status: "spark" as const, parentId: "static-bloom", branchNote: "Try a quieter direction", eraLabel: "", emotionTag: "", initialDriveNote: "" };

  it("accepts a title-only Spark without era, feeling, drive or recipe", () => {
    expect(canCreateEntry(spark)).toBe(true);
  });
  it("accepts a memo-only Spark without a title", () => {
    expect(canCreateEntry({ ...spark, title: "", audioUrl: "/audio/static-bloom.mp3" })).toBe(true);
  });
  it("rejects a Spark with neither title nor memo even if it has a rough link", () => {
    const linkOnly = { ...spark, title: "  ", liveUrl: "https://example.com" };
    expect(canCreateEntry(linkOnly)).toBe(false);
  });
  it("keeps finished pieces' required context", () => {
    expect(canCreateEntry({ ...spark, status: "piece" })).toBe(false);
    expect(canCreateEntry({ ...entry, status: "piece" })).toBe(true);
  });
  it("preserves Spark status and branch fields through store merge and archive restore", () => {
    const state: StoredState = { entries: [spark], memos: {}, revisits: {} };
    const restored = parseArchive(JSON.stringify(buildArchive(state)));
    expect(restored.entries[0]).toMatchObject({ status: "spark", parentId: "static-bloom", branchNote: "Try a quieter direction" });
    expect(mergeArtworks(artworks, restored).find((a) => a.id === spark.id)).toMatchObject({ status: "spark", parentId: "static-bloom", branchNote: "Try a quieter direction" });
  });
  it("an import cannot change an existing Spark into a piece or rewrite its root", () => {
    const current: StoredState = { entries: [spark], memos: {}, revisits: {} };
    const incoming: StoredState = { entries: [{ ...spark, status: "piece", parentId: "moodboard-os", branchNote: "Changed" }], memos: {}, revisits: {} };
    expect(mergeImported(current, incoming).state.entries[0]).toMatchObject({ status: "spark", parentId: "static-bloom", branchNote: "Try a quieter direction" });
  });
});

describe("reset", () => {
  it("empty state means there is nothing to reset", () => {
    expect(hasLocalChanges(EMPTY_STATE)).toBe(false);
    expect(hasLocalChanges({ entries: [entry], memos: {}, revisits: {} })).toBe(true);
  });

  it("a revisit note alone counts as something to reset", () => {
    expect(hasLocalChanges(withRevisitMemo(EMPTY_STATE, "static-bloom", revisit("a", "2026-11-24T10:00:00Z")))).toBe(true);
  });
});

describe("slugify", () => {
  it("turns a title into a web address", () => {
    expect(slugify("Static Bloom #2!")).toBe("static-bloom-2");
    expect(slugify("!!!")).toBe("untitled");
  });
});

function revisit(id: string, recordedAt: string): RevisitMemo {
  return { id, audioUrl: `data:audio/webm;base64,${id}`, durationSec: 5, recordedAt };
}

const memo = { audioUrl: "data:audio/webm;base64,NEW", audioMeta: { durationSeconds: 4, recordedAt: "2026-11-24T13:00:00Z" } };

describe("original memo is protected", () => {
  it("refuses to replace a piece's existing original memo", () => {
    const staticBloom = artworks.find((a) => a.id === "static-bloom")!;
    expect(() => withOriginalMemo(EMPTY_STATE, staticBloom, memo)).toThrow(OriginalMemoLockedError);
  });

  it("allows attaching the original memo to a piece that has none", () => {
    const chromatic = artworks.find((a) => a.id === "chromatic-burst")!;
    const next = withOriginalMemo(EMPTY_STATE, chromatic, memo);
    expect(mergeArtworks(artworks, next).find((a) => a.id === "chromatic-burst")!.audioUrl).toBe(memo.audioUrl);
  });

  it("a revisit note is appended without touching the original memo", () => {
    const state = withRevisitMemo(
      withRevisitMemo(EMPTY_STATE, "static-bloom", revisit("second", "2026-11-24T12:00:00Z")),
      "static-bloom",
      revisit("first", "2026-11-20T12:00:00Z"),
    );
    const piece = mergeArtworks(artworks, state).find((a) => a.id === "static-bloom")!;
    expect(piece.audioUrl).toBe("/audio/static-bloom.mp3");
    expect(piece.revisitMemos!.map((r) => r.id)).toEqual(["first", "second"]);
  });
});

describe("moving from the old browser storage", () => {
  it("loads a Stage 2 save that has no revisit notes", () => {
    expect(normalizeState({ entries: [entry], memos: {} } as Partial<StoredState>).revisits).toEqual({});
  });

  it("keeps everything from the old save when nothing is stored yet", () => {
    const legacy: StoredState = { entries: [entry], memos: { "chromatic-burst": memo }, revisits: {} };
    expect(migrateLegacy(null, legacy)).toEqual(legacy);
  });

  it("adds old items to what is stored without duplicates", () => {
    const stored: StoredState = { entries: [entry], memos: {}, revisits: {} };
    const legacy: StoredState = { entries: [entry, { ...entry, id: "older" }], memos: {}, revisits: {} };
    expect(migrateLegacy(stored, legacy).entries.map((e) => e.id).sort()).toEqual(["new-piece", "older"]);
  });
});

describe("export / import archive", () => {
  const local: StoredState = {
    entries: [entry],
    memos: { "chromatic-burst": memo },
    revisits: { "static-bloom": [revisit("a", "2026-11-24T10:00:00Z")] },
  };

  it("an exported archive imports back to the same data", () => {
    expect(parseArchive(JSON.stringify(buildArchive(local)))).toEqual(local);
  });

  it("rejects files that aren't archives", () => {
    expect(() => parseArchive("not json")).toThrow(ArchiveError);
    expect(() => parseArchive(JSON.stringify({ app: "something-else", version: 1, data: {} }))).toThrow(ArchiveError);
  });

  it("importing never overwrites an existing piece or original memo", () => {
    const incoming: StoredState = {
      entries: [{ ...entry, title: "Changed title" }],
      memos: { "chromatic-burst": { ...memo, audioUrl: "data:audio/webm;base64,OTHER" } },
      revisits: {},
    };
    const { state, added } = mergeImported(local, incoming);
    expect(state.entries[0].title).toBe("New Piece");
    expect(state.memos["chromatic-burst"].audioUrl).toBe(memo.audioUrl);
    expect(added).toEqual({ entries: 0, memos: 0, revisits: 0 });
  });

  it("importing adds only revisit notes that are new", () => {
    const incoming: StoredState = {
      entries: [],
      memos: {},
      revisits: { "static-bloom": [revisit("a", "2026-11-24T10:00:00Z"), revisit("b", "2026-11-25T10:00:00Z")] },
    };
    const { state, added } = mergeImported(local, incoming);
    expect(state.revisits["static-bloom"].map((r) => r.id)).toEqual(["a", "b"]);
    expect(added.revisits).toBe(1);
  });

  it("importing merges spatial voice pins without overwriting existing pins", () => {
    const withPin: StoredState = {
      ...local,
      pins: { "static-bloom": [{ id: "pin-1", xPct: 20, yPct: 30, audioUrl: "data:audio/webm;base64,ONE", durationSec: 4 }] },
    };
    const incoming: StoredState = {
      entries: [],
      memos: {},
      revisits: {},
      pins: {
        "static-bloom": [
          { id: "pin-1", xPct: 99, yPct: 99, audioUrl: "data:audio/webm;base64,CLOBBER", durationSec: 9 },
          { id: "pin-2", xPct: 50, yPct: 60, audioUrl: "data:audio/webm;base64,TWO", durationSec: 3 },
        ],
      },
    };
    const { state, added } = mergeImported(withPin, incoming);
    expect(state.pins?.["static-bloom"].map((p) => p.id)).toEqual(["pin-1", "pin-2"]);
    expect(state.pins?.["static-bloom"][0].xPct).toBe(20);
    expect(added.pins).toBe(1);
  });

  it("rejects archives containing path-traversal IDs", () => {
    const crafted = buildArchive({
      entries: [{ ...entry, id: "../../etc/passwd" }],
      memos: {},
      revisits: {},
    });
    expect(() => parseArchive(JSON.stringify(crafted))).toThrow(ArchiveError);
  });

  it("serializes media:<sha256> refs via chunked Blob parts (>1.5MB) and round-trips identically", async () => {
    // 1.7 MB binary payload (> BASE64_CHUNK_BYTES = 1.5 MB) to exercise multi-chunk streaming
    const payload = new Uint8Array(1_750_003);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 17 + 3) & 0xff;
    const hash = "e".repeat(64);
    const ref = makeMediaRef(hash);

    const stateWithMedia: StoredState = {
      entries: [
        {
          ...entry,
          mediaPreview: { kind: "video", src: ref, poster: ref, alt: "chunked video" },
          audioUrl: ref,
        },
      ],
      memos: {},
      revisits: {},
      pins: {
        [entry.id]: [{ id: "pin-1", xPct: 10, yPct: 20, audioUrl: ref, durationSec: 2 }],
      },
    };

    const blob = await serializeArchiveToBlob(stateWithMedia, async (h) =>
      h === hash ? { blob: new Blob([payload], { type: "video/mp4" }), mimeType: "video/mp4" } : undefined,
    );
    expect(blob).toBeInstanceOf(Blob);

    const text = await blob.text();
    const parsed = parseArchive(text);
    const expectedDataUrl = `data:video/mp4;base64,${Buffer.from(payload).toString("base64")}`;
    expect(parsed.entries[0].audioUrl).toBe(expectedDataUrl);
    if (parsed.entries[0].mediaPreview.kind === "video") {
      expect(parsed.entries[0].mediaPreview.src).toBe(expectedDataUrl);
    }
    expect(parsed.pins?.[entry.id][0].audioUrl).toBe(expectedDataUrl);
  });
});
