import { describe, expect, it } from "vitest";
import { artworks, type Artwork } from "./artworks";
import {
  groupEras,
  getDriftPairs,
  getUnvisitedTimeCapsules,
  filterDriftPairsByEra,
  filterCapsulesByEra,
} from "./drift";

const basePiece: Artwork = {
  ...artworks[0],
  id: "test-root",
  title: "Test Root",
  dateCreated: "2025-01-01",
  eraLabel: "Initial Era",
  medium: "ai-image",
  emotionTag: "Wired",
  initialDriveNote: "Initial impulse quote",
  audioUrl: "/audio/test-root.mp3",
  audioMeta: {
    durationSeconds: 30,
    recordedAt: "2025-01-01T10:00:00",
    recordedOn: "Studio mic",
  },
  revisitMemos: [],
};

describe("drift pure helpers", () => {
  describe("groupEras", () => {
    it("returns empty array for empty input", () => {
      expect(groupEras([])).toEqual([]);
    });

    it("groups artworks by era, tallies counts, and sorts mediums and emotions by frequency", () => {
      const items: Artwork[] = [
        {
          ...basePiece,
          id: "1",
          eraLabel: "Era One",
          medium: "ai-image",
          emotionTag: "Wired",
          dateCreated: "2025-02-01",
        },
        {
          ...basePiece,
          id: "2",
          eraLabel: "Era One",
          medium: "ai-image",
          emotionTag: "Curious",
          dateCreated: "2025-02-15",
        },
        {
          ...basePiece,
          id: "3",
          eraLabel: "Era One",
          medium: "traditional-digital",
          emotionTag: "Wired",
          dateCreated: "2025-02-20",
        },
        {
          ...basePiece,
          id: "4",
          eraLabel: "Era Two",
          medium: "web-ui",
          emotionTag: "Hyped",
          dateCreated: "2025-01-10",
        },
      ];

      const groups = groupEras(items);
      expect(groups).toHaveLength(2);

      // Era One has latest date 2025-02-20, so it appears first
      expect(groups[0].eraLabel).toBe("Era One");
      expect(groups[0].count).toBe(3);
      expect(groups[0].dominantMediums).toEqual(["ai-image", "traditional-digital"]);
      expect(groups[0].topEmotions).toEqual(["Wired", "Curious"]);

      expect(groups[1].eraLabel).toBe("Era Two");
      expect(groups[1].count).toBe(1);
      expect(groups[1].dominantMediums).toEqual(["web-ui"]);
      expect(groups[1].topEmotions).toEqual(["Hyped"]);
    });

    it("handles seed artworks without error and reflects portfolio data", () => {
      const groups = groupEras(artworks);
      expect(groups.length).toBeGreaterThan(0);
      const labels = groups.map((g) => g.eraLabel);
      expect(labels).toContain("Late Night Spark");
      expect(labels).toContain("Summer Break Drift");
    });
  });

  describe("getDriftPairs", () => {
    it("ignores pieces with neither revisit memos nor branches", () => {
      const solitary: Artwork = {
        ...basePiece,
        id: "solitary",
        revisitMemos: [],
      };
      expect(getDriftPairs([solitary])).toEqual([]);
    });

    it("pairs a piece having revisit memos with its latest revisit memo", () => {
      const revisited: Artwork = {
        ...basePiece,
        id: "rev-piece",
        revisitMemos: [
          {
            id: "rv-1",
            audioUrl: "/audio/rv1.mp3",
            durationSec: 20,
            recordedAt: "2025-06-01T12:00:00",
            label: "First reflection",
          },
          {
            id: "rv-2",
            audioUrl: "/audio/rv2.mp3",
            durationSec: 25,
            recordedAt: "2025-09-01T15:00:00",
            label: "Second reflection",
          },
        ],
      };

      const pairs = getDriftPairs([revisited]);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].piece.id).toBe("rev-piece");
      expect(pairs[0].now.kind).toBe("revisit");
      expect(pairs[0].now.audioUrl).toBe("/audio/rv2.mp3");
      expect(pairs[0].now.label).toBe("Second reflection");
    });

    it("pairs a piece having branches with its latest branch direction", () => {
      const root: Artwork = { ...basePiece, id: "root" };
      const branch1: Artwork = {
        ...basePiece,
        id: "b1",
        parentId: "root",
        title: "Branch One",
        branchNote: "First spin-off note",
        dateCreated: "2025-03-01",
        audioUrl: "/audio/b1.mp3",
      };
      const branch2: Artwork = {
        ...basePiece,
        id: "b2",
        parentId: "root",
        title: "Branch Two",
        branchNote: "Second spin-off note",
        dateCreated: "2025-07-01",
        audioUrl: "/audio/b2.mp3",
      };

      const pairs = getDriftPairs([root, branch1, branch2]);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].piece.id).toBe("root");
      expect(pairs[0].now.kind).toBe("branch");
      expect(pairs[0].now.label).toContain("Branch Two");
      expect(pairs[0].now.note).toBe("Second spin-off note");
      expect(pairs[0].now.audioUrl).toBe("/audio/b2.mp3");
      expect(pairs[0].now.branchPiece?.id).toBe("b2");
    });

    it("chooses the newer reflection when a piece has both revisit notes and branches", () => {
      const root: Artwork = {
        ...basePiece,
        id: "root-both",
        revisitMemos: [
          {
            id: "rv-old",
            audioUrl: "/audio/rv-old.mp3",
            durationSec: 15,
            recordedAt: "2025-04-01T12:00:00",
            label: "Early revisit",
          },
        ],
      };
      const laterBranch: Artwork = {
        ...basePiece,
        id: "branch-later",
        parentId: "root-both",
        title: "Later Branch",
        branchNote: "Branch created months later",
        dateCreated: "2025-08-01",
        audioUrl: "/audio/branch-later.mp3",
        audioMeta: {
          durationSeconds: 19,
          recordedAt: "2025-08-01T14:00:00",
        },
      };

      // Branch is later (Aug 2025 vs Apr 2025)
      const pairs = getDriftPairs([root, laterBranch]);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].now.kind).toBe("branch");
      expect(pairs[0].now.label).toContain("Later Branch");

      // Now test when a revisit note was recorded even later (Nov 2026)
      const rootWithNewerRevisit: Artwork = {
        ...root,
        revisitMemos: [
          ...root.revisitMemos!,
          {
            id: "rv-newest",
            audioUrl: "/audio/rv-newest.mp3",
            durationSec: 40,
            recordedAt: "2026-11-24T18:00:00",
            label: "Reflecting in late 2026",
          },
        ],
      };

      const pairs2 = getDriftPairs([rootWithNewerRevisit, laterBranch]);
      expect(pairs2).toHaveLength(1);
      expect(pairs2[0].now.kind).toBe("revisit");
      expect(pairs2[0].now.label).toBe("Reflecting in late 2026");
    });

    it("finds drift pair in seed artworks (static-bloom branched into tidal-memory and moodboard-os)", () => {
      const pairs = getDriftPairs(artworks);
      const staticBloomPair = pairs.find((p) => p.piece.id === "static-bloom");
      expect(staticBloomPair).toBeDefined();
      expect(staticBloomPair?.now.kind).toBe("branch");
      // Latest branch of static-bloom is moodboard-os (2025-09-10 vs 2025-06-02)
      expect(staticBloomPair?.now.branchPiece?.id).toBe("moodboard-os");
    });
  });

  describe("getUnvisitedTimeCapsules", () => {
    it("returns pieces with audioUrl and zero revisit memos", () => {
      const unvisited: Artwork = {
        ...basePiece,
        id: "unvisited",
        audioUrl: "/audio/memo.mp3",
        revisitMemos: [],
      };
      const visited: Artwork = {
        ...basePiece,
        id: "visited",
        audioUrl: "/audio/memo.mp3",
        revisitMemos: [
          {
            id: "rv",
            audioUrl: "/audio/rv.mp3",
            durationSec: 10,
            recordedAt: "2025-05-01T10:00:00",
          },
        ],
      };
      const noAudio: Artwork = {
        ...basePiece,
        id: "no-audio",
        audioUrl: null,
        revisitMemos: [],
      };

      const capsules = getUnvisitedTimeCapsules([unvisited, visited, noAudio]);
      expect(capsules.map((c) => c.id)).toEqual(["unvisited"]);
    });

    it("identifies unvisited capsules in seed data", () => {
      const capsules = getUnvisitedTimeCapsules(artworks);
      const ids = capsules.map((c) => c.id);
      expect(ids).toContain("arcana-small-hours");
      expect(ids).toContain("tidal-memory");
      expect(ids).toContain("moodboard-os");
      // chromatic-burst has audioUrl: null, so it shouldn't be an unvisited time capsule
      expect(ids).not.toContain("chromatic-burst");
    });
  });

  describe("era filtering", () => {
    it("filters drift pairs by era label", () => {
      const pairs = getDriftPairs(artworks);
      const filtered = filterDriftPairsByEra(pairs, "Late Night Spark");
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((p) => p.piece.eraLabel === "Late Night Spark")).toBe(true);

      const allAgain = filterDriftPairsByEra(pairs, null);
      expect(allAgain).toEqual(pairs);
    });

    it("filters unvisited capsules by era label", () => {
      const capsules = getUnvisitedTimeCapsules(artworks);
      const examWeek = filterCapsulesByEra(capsules, "Exam Week");
      expect(examWeek.length).toBe(1);
      expect(examWeek[0].id).toBe("arcana-small-hours");

      const noneMatch = filterCapsulesByEra(capsules, "Nonexistent Era");
      expect(noneMatch).toHaveLength(0);
    });
  });
});
