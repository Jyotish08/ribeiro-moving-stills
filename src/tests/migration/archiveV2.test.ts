import { describe, expect, it } from "vitest";
import type { Artwork } from "../../data/artworks";
import type { Room } from "../../data/rooms";
import { migrateLegacyArchive } from "../../lib/migration/archiveV2";

describe("archiveV2 migration", () => {
  it("maps Artwork, voicePins, Room, and sealedUntil without losing data or creating confirmed decisions", () => {
    const artwork: Artwork = {
      id: "art-sealed",
      title: "Midnight Study",
      dateCreated: "2026-02-01",
      eraLabel: "Night",
      medium: "ai-image",
      emotionTag: "Calm",
      initialDriveNote: "Quiet reflection",
      audioUrl: "/audio/sample.mp3",
      audioMeta: { durationSeconds: 20, recordedAt: "2026-02-01T00:00:00.000Z" },
      mediaPreview: { kind: "image", src: "/img/study.jpg", alt: "Study" },
      parentId: "art-parent",
      sealedUntil: "2099-01-01T00:00:00.000Z",
      voicePins: [{ id: "pin-1", xPct: 40, yPct: 50, audioUrl: "/audio/pin.mp3", durationSec: 8, label: "Corner detail" }],
      revisitMemos: [{ id: "rev-1", audioUrl: "/audio/rev.mp3", durationSec: 12, recordedAt: "2026-03-01T00:00:00.000Z", note: "Looking back" }],
    };

    const room: Room = {
      id: "rm-1",
      slug: "night-room",
      title: "Night Room",
      subtitle: "Curated studies",
      artworkIds: ["art-sealed"],
      createdAt: "2026-02-02T00:00:00.000Z",
    };

    const result = migrateLegacyArchive({
      contextId: "ctx-arch",
      artworks: [artwork],
      rooms: [room],
      nowMs: Date.parse("2026-12-01T00:00:00.000Z"),
    });

    expect(result.moments).toHaveLength(1);
    expect(result.moments[0].parentMomentIds).toEqual(["art-parent"]);
    expect(result.moments[0].visibility).toBe("private");
    expect(result.moments[0].originalContext.voiceAssetHash).toBe("/audio/sample.mp3");
    expect(result.moments[0].updates).toHaveLength(1);
    expect(result.selections).toHaveLength(1);
    expect(result.selections[0].visibility).toBe("private");
    expect(result.preparations).toHaveLength(1);
    expect(result.preparations[0].items[0].targetId).toBe("art-sealed");
  });
});
