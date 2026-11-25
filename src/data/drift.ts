import {
  type Artwork,
  type AudioMeta,
  type Medium,
  formatArtworkDate,
} from "./artworks";
import { getChildren } from "./lineage";
import { revisitLabel } from "./artworkStore";

export interface EraSnapshot {
  eraLabel: string;
  count: number;
  dominantMediums: Medium[];
  topEmotions: string[];
  latestDate: string;
}

export type DriftNowKind = "revisit" | "branch";

export interface DriftNow {
  kind: DriftNowKind;
  recordedAt: string;
  label: string;
  note: string;
  audioUrl: string | null;
  audioMeta: AudioMeta;
  branchPiece?: Artwork;
}

export interface DriftPair {
  piece: Artwork;
  now: DriftNow;
}

/**
 * Groups artworks (both finished pieces and sparks) by eraLabel.
 * For each era, computes total works, dominant mediums sorted by frequency,
 * and top emotions sorted by frequency.
 * Eras are ordered newest first by the latest creation date in that era.
 */
export function groupEras(all: Artwork[]): EraSnapshot[] {
  if (all.length === 0) return [];

  const groups = new Map<
    string,
    {
      artworks: Artwork[];
      latestDate: string;
      mediumCounts: Map<Medium, number>;
      emotionCounts: Map<string, number>;
    }
  >();

  for (const a of all) {
    const rawEra = a.eraLabel?.trim();
    const era = rawEra || "Untitled Era";

    let group = groups.get(era);
    if (!group) {
      group = {
        artworks: [],
        latestDate: a.dateCreated,
        mediumCounts: new Map<Medium, number>(),
        emotionCounts: new Map<string, number>(),
      };
      groups.set(era, group);
    }

    group.artworks.push(a);
    if (a.dateCreated.localeCompare(group.latestDate) > 0) {
      group.latestDate = a.dateCreated;
    }

    if (a.medium) {
      group.mediumCounts.set(a.medium, (group.mediumCounts.get(a.medium) ?? 0) + 1);
    }

    const emotion = a.emotionTag?.trim();
    if (emotion) {
      group.emotionCounts.set(emotion, (group.emotionCounts.get(emotion) ?? 0) + 1);
    }
  }

  const result: EraSnapshot[] = [];

  for (const [eraLabel, g] of groups.entries()) {
    // Sort mediums descending by frequency, with stable tie-breaking
    const dominantMediums = Array.from(g.mediumCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([m]) => m);

    // Sort emotions descending by frequency, with stable tie-breaking
    const topEmotions = Array.from(g.emotionCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([e]) => e);

    result.push({
      eraLabel,
      count: g.artworks.length,
      dominantMediums,
      topEmotions,
      latestDate: g.latestDate,
    });
  }

  // Sort eras newest first by latestDate
  return result.sort((a, b) => b.latestDate.localeCompare(a.latestDate));
}

/**
 * Finds all pieces that have at least one revisit memo or have branched into a newer direction.
 * Pairs the piece's original state (Then) with its latest reflection or branch (Now).
 * If a piece has both revisit memos and branches, chooses whichever reflection is newer.
 */
export function getDriftPairs(all: Artwork[]): DriftPair[] {
  const pairs: DriftPair[] = [];

  for (const piece of all) {
    const revisits = piece.revisitMemos ?? [];
    const branches = getChildren(piece, all);

    if (revisits.length === 0 && branches.length === 0) {
      continue;
    }

    const latestRevisit = revisits.length > 0 ? revisits[revisits.length - 1] : undefined;

    // Sort branches by creation date descending (newest branch first)
    const sortedBranches = branches.slice().sort((a, b) => {
      const cmp = b.dateCreated.localeCompare(a.dateCreated);
      if (cmp !== 0) return cmp;
      const recA = a.audioMeta?.recordedAt ?? "";
      const recB = b.audioMeta?.recordedAt ?? "";
      return recB.localeCompare(recA);
    });
    const latestBranch = sortedBranches.length > 0 ? sortedBranches[0] : undefined;

    let now: DriftNow;

    if (latestRevisit && !latestBranch) {
      now = {
        kind: "revisit",
        recordedAt: latestRevisit.recordedAt,
        label: latestRevisit.label ?? revisitLabel(latestRevisit.recordedAt),
        note: latestRevisit.label ?? `Listening back — ${formatArtworkDate(latestRevisit.recordedAt)}`,
        audioUrl: latestRevisit.audioUrl,
        audioMeta: {
          durationSeconds: latestRevisit.durationSec,
          recordedAt: latestRevisit.recordedAt,
          recordedOn: "Revisit reflection",
        },
      };
    } else if (latestBranch && !latestRevisit) {
      const branchDate = latestBranch.dateCreated;
      now = {
        kind: "branch",
        recordedAt: branchDate,
        label: `Branched into “${latestBranch.title}”`,
        note: latestBranch.branchNote || latestBranch.initialDriveNote || "New branch direction",
        audioUrl: latestBranch.audioUrl,
        audioMeta: latestBranch.audioMeta,
        branchPiece: latestBranch,
      };
    } else if (latestRevisit && latestBranch) {
      const revisitDay = latestRevisit.recordedAt.slice(0, 10);
      const branchDay = latestBranch.dateCreated;

      if (revisitDay.localeCompare(branchDay) >= 0) {
        now = {
          kind: "revisit",
          recordedAt: latestRevisit.recordedAt,
          label: latestRevisit.label ?? revisitLabel(latestRevisit.recordedAt),
          note: latestRevisit.label ?? `Listening back — ${formatArtworkDate(latestRevisit.recordedAt)}`,
          audioUrl: latestRevisit.audioUrl,
          audioMeta: {
            durationSeconds: latestRevisit.durationSec,
            recordedAt: latestRevisit.recordedAt,
            recordedOn: "Revisit reflection",
          },
        };
      } else {
        now = {
          kind: "branch",
          recordedAt: latestBranch.dateCreated,
          label: `Branched into “${latestBranch.title}”`,
          note: latestBranch.branchNote || latestBranch.initialDriveNote || "New branch direction",
          audioUrl: latestBranch.audioUrl,
          audioMeta: latestBranch.audioMeta,
          branchPiece: latestBranch,
        };
      }
    } else {
      continue;
    }

    pairs.push({ piece, now });
  }

  // Preserve newest first by piece creation date
  return pairs.sort((a, b) => b.piece.dateCreated.localeCompare(a.piece.dateCreated));
}

/**
 * Returns pieces that have an original voice memo but zero revisit memos yet.
 */
export function getUnvisitedTimeCapsules(all: Artwork[]): Artwork[] {
  return all
    .filter((a) => !!a.audioUrl && (!a.revisitMemos || a.revisitMemos.length === 0))
    .sort((a, b) => b.dateCreated.localeCompare(a.dateCreated));
}

/**
 * Filters drift pairs by era label (case and whitespace trimmed).
 */
export function filterDriftPairsByEra(pairs: DriftPair[], eraLabel: string | null): DriftPair[] {
  if (!eraLabel) return pairs;
  const target = eraLabel.trim().toLowerCase();
  return pairs.filter((p) => p.piece.eraLabel.trim().toLowerCase() === target);
}

/**
 * Filters unvisited capsules by era label (case and whitespace trimmed).
 */
export function filterCapsulesByEra(capsules: Artwork[], eraLabel: string | null): Artwork[] {
  if (!eraLabel) return capsules;
  const target = eraLabel.trim().toLowerCase();
  return capsules.filter((c) => c.eraLabel.trim().toLowerCase() === target);
}
