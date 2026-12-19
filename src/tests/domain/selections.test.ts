import { describe, expect, it } from "vitest";
import { createMoment } from "../../domain/moments";
import {
  createAnchoredSelection,
  resolveSelectionAnchor,
  spatialPinToImageRegionSelection,
} from "../../domain/selections";

describe("selections anchored to immutable hashes and revisions", () => {
  it("anchors audio_range selections strictly to immutable assetHash", () => {
    const audio = createMoment({
      contextId: "ctx-1",
      kind: "audio",
      title: "Studio memo",
      assetHash: "sha256:abc123",
    });

    const sel = createAnchoredSelection({
      contextId: "ctx-1",
      moment: audio,
      anchor: { kind: "audio_range", startMs: 2500, endMs: 9000 },
      label: "Key takeaway",
      excerpt: "Keep the hero quiet.",
    });

    expect(sel.assetHash).toBe("sha256:abc123");
    expect(sel.anchor.startMs).toBe(2500);
    expect(sel.anchor.endMs).toBe(9000);
    expect(resolveSelectionAnchor(sel, audio).status).toBe("valid");

    const replaced = { ...audio, assetHash: "sha256:different" };
    expect(resolveSelectionAnchor(sel, replaced).status).toBe("stale_hash");
  });

  it("refuses to silently shift text_range offsets when the source text changes", () => {
    const note = createMoment({
      contextId: "ctx-1",
      kind: "note",
      title: "Draft brief",
      body: "Original opening sentence with important context.",
    });

    const sel = createAnchoredSelection({
      contextId: "ctx-1",
      moment: note,
      anchor: { kind: "text_range", startOffset: 9, endOffset: 25 },
      sourceRevision: 2,
    });

    expect(sel.excerpt).toBe("opening sentence");
    expect(resolveSelectionAnchor(sel, note, 2).status).toBe("valid");

    const edited = { ...note, body: "Completely rewritten opening paragraph." };
    const resolution = resolveSelectionAnchor(sel, edited, 3);
    expect(resolution.status).toBe("stale_hash");
    expect(resolution.warning).toMatch(/source text has changed/i);
    expect(sel.excerpt).toBe("opening sentence");
  });

  it("exposes legacy spatial voice pins as image_region selections without breaking them", () => {
    const image = createMoment({
      contextId: "ctx-1",
      kind: "image",
      title: "Poster proof",
      assetHash: "sha256:img1",
    });

    const legacyPin = {
      id: "pin-9",
      x: 0.42,
      y: 0.65,
      label: "Contrast note",
      audioUrl: "/audio/sample.mp3",
    };

    const sel = spatialPinToImageRegionSelection(legacyPin, "ctx-1", image);
    expect(sel.anchor.kind).toBe("image_region");
    expect(sel.anchor.xPct).toBeCloseTo(42);
    expect(sel.anchor.yPct).toBeCloseTo(65);
    expect(sel.extensions?.legacyPinId).toBe("pin-9");
    expect(legacyPin.x).toBe(0.42);
  });
});
