import type { HandoffSnapshot, HandoffSnapshotItem } from "./types.js";

export interface ChangedSnapshotItem {
  key: string;
  previous: HandoffSnapshotItem;
  current: HandoffSnapshotItem;
  reasons: string[];
}

export interface HandoffDiff {
  previousSnapshotId: string;
  currentSnapshotId: string;
  previousRevision: number;
  currentRevision: number;
  added: HandoffSnapshotItem[];
  removed: HandoffSnapshotItem[];
  changed: ChangedSnapshotItem[];
  unchanged: HandoffSnapshotItem[];
  changedDecisions: ChangedSnapshotItem[];
}

function itemStableKey(item: HandoffSnapshotItem): string {
  // Prefer refId for preparation-backed items so version replacements compare apples-to-apples;
  // fall back to resolvedId for decision/auto-included entries.
  return `${item.kind}:${item.refId || item.resolvedId}`;
}

/**
 * Deterministic diff between two frozen HandoffSnapshots using stable IDs,
 * asset hashes, approved current versions, and explicit decision changes.
 */
export function compareHandoffs(
  previous: HandoffSnapshot,
  current: HandoffSnapshot,
): HandoffDiff {
  const prevMap = new Map<string, HandoffSnapshotItem>();
  for (const item of previous.items) {
    prevMap.set(itemStableKey(item), item);
  }

  const currMap = new Map<string, HandoffSnapshotItem>();
  for (const item of current.items) {
    currMap.set(itemStableKey(item), item);
  }

  const added: HandoffSnapshotItem[] = [];
  const removed: HandoffSnapshotItem[] = [];
  const changed: ChangedSnapshotItem[] = [];
  const unchanged: HandoffSnapshotItem[] = [];
  const changedDecisions: ChangedSnapshotItem[] = [];

  for (const [key, curr] of currMap.entries()) {
    const prev = prevMap.get(key);
    if (!prev) {
      added.push(curr);
      continue;
    }

    const reasons: string[] = [];
    if (prev.resolvedId !== curr.resolvedId) {
      reasons.push(`version changed (${prev.resolvedId} -> ${curr.resolvedId})`);
    }
    if (prev.assetHash !== curr.assetHash) {
      reasons.push("file content hash changed");
    }
    if (prev.summary !== curr.summary) {
      reasons.push("summary text updated");
    }
    if (prev.status !== curr.status) {
      reasons.push(`status changed (${prev.status} -> ${curr.status})`);
    }
    if (prev.visibility !== curr.visibility) {
      reasons.push(`visibility changed (${prev.visibility} -> ${curr.visibility})`);
    }

    if (reasons.length > 0) {
      const entry: ChangedSnapshotItem = { key, previous: prev, current: curr, reasons };
      changed.push(entry);
      if (curr.kind === "decision") {
        changedDecisions.push(entry);
      }
    } else {
      unchanged.push(curr);
    }
  }

  for (const [key, prev] of prevMap.entries()) {
    if (!currMap.has(key)) {
      removed.push(prev);
    }
  }

  return {
    previousSnapshotId: previous.id,
    currentSnapshotId: current.id,
    previousRevision: previous.contextRevision,
    currentRevision: current.contextRevision,
    added,
    removed,
    changed,
    unchanged,
    changedDecisions,
  };
}
