import { resolveSelectionAnchor } from "./selections.js";
import type {
  HandoffSnapshot,
  Id,
  Preparation,
  PreparationItemRef,
  WorkspaceState,
} from "./types.js";

export interface VersionResolutionNotice {
  ref: PreparationItemRef;
  status: "current" | "upgraded" | "newer_approved_available" | "missing" | "stale_selection";
  previousMomentId?: Id;
  resolvedMomentId?: Id;
  previousTitle?: string;
  resolvedTitle?: string;
  familyLabel?: string;
  reason?: string;
  /** True if resolved ID differs from what was frozen in `lastSnapshotId`. */
  changedSinceLastSnapshot: boolean;
}

export interface PreparationVersionCheck {
  preparationId: Id;
  lastSnapshot?: HandoffSnapshot;
  notices: VersionResolutionNotice[];
  hasUpdates: boolean;
  missingCount: number;
  newerApprovedCount: number;
}

/**
 * Resolves each reusable Preparation item against the latest workspace state.
 * - `current_version` ALWAYS resolves to `VersionFamily.currentMomentId`
 *   (explicitly approved current version), NEVER the newest unapproved draft.
 * - `fixed_moment` stays pinned to its exact original, surfacing a calm prompt
 *   if a newer approved version exists.
 * - Detects missing/withdrawn sources and replacements since `lastSnapshotId`.
 */
export function checkPreparationVersions(
  state: WorkspaceState,
  prep: Preparation,
): PreparationVersionCheck {
  const momentById = new Map(state.moments.map((m) => [m.id, m]));
  const familyById = new Map(state.versionFamilies.map((f) => [f.id, f]));
  const selectionById = new Map(state.selections.map((s) => [s.id, s]));
  const decisionById = new Map(state.decisions.map((d) => [d.id, d]));

  const lastSnapshot = prep.lastSnapshotId
    ? state.snapshots.find((s) => s.id === prep.lastSnapshotId)
    : [...state.snapshots]
        .filter((s) => s.preparationId === prep.id)
        .sort((a, b) => b.contextRevision - a.contextRevision)[0];

  const snapshotByRefId = new Map(
    (lastSnapshot?.items ?? []).map((item) => [item.refId, item]),
  );

  const notices: VersionResolutionNotice[] = [];

  for (const ref of prep.items) {
    const snapItem = snapshotByRefId.get(ref.id);

    if (ref.kind === "current_version") {
      const family = familyById.get(ref.versionFamilyId || ref.targetId);
      // STRICT: only resolve to explicit human-approved currentMomentId, never newest draft
      const approvedId = family?.currentMomentId;
      const resolvedMoment = approvedId ? momentById.get(approvedId) : undefined;

      if (!family || !approvedId || !resolvedMoment) {
        notices.push({
          ref,
          status: "missing",
          previousMomentId: snapItem?.resolvedId ?? ref.targetId,
          familyLabel: family?.label,
          reason: family
            ? "No approved current version is set for this group yet."
            : "Version group is missing.",
          changedSinceLastSnapshot: Boolean(snapItem),
        });
        continue;
      }

      const prevId = snapItem?.resolvedId ?? ref.targetId;
      const changedSinceSnap = Boolean(snapItem && snapItem.resolvedId !== approvedId);
      const prevMoment = momentById.get(prevId);

      notices.push({
        ref,
        status: prevId !== approvedId ? "upgraded" : "current",
        previousMomentId: prevId,
        resolvedMomentId: approvedId,
        previousTitle: prevMoment?.title || prevMoment?.originalFilename || snapItem?.title,
        resolvedTitle: resolvedMoment.title || resolvedMoment.originalFilename,
        familyLabel: family.label,
        reason:
          prevId !== approvedId
            ? `Resolved to approved current version "${resolvedMoment.title || resolvedMoment.originalFilename}".`
            : undefined,
        changedSinceLastSnapshot: changedSinceSnap,
      });
      continue;
    }

    if (ref.kind === "fixed_moment") {
      const original = momentById.get(ref.targetId);
      if (!original) {
        notices.push({
          ref,
          status: "missing",
          previousMomentId: ref.targetId,
          reason: "Pinned original item is no longer present.",
          changedSinceLastSnapshot: Boolean(snapItem),
        });
        continue;
      }

      const family = original.versionFamilyId
        ? familyById.get(original.versionFamilyId)
        : undefined;
      const newerApprovedId =
        family?.currentMomentId && family.currentMomentId !== original.id
          ? family.currentMomentId
          : undefined;
      const newerMoment = newerApprovedId ? momentById.get(newerApprovedId) : undefined;

      if (newerMoment) {
        notices.push({
          ref,
          status: "newer_approved_available",
          previousMomentId: original.id,
          resolvedMomentId: newerMoment.id,
          previousTitle: original.title || original.originalFilename,
          resolvedTitle: newerMoment.title || newerMoment.originalFilename,
          familyLabel: family?.label,
          reason: `Newer approved version available for "${family?.label ?? "this file"}". Pinned setup kept the original.`,
          changedSinceLastSnapshot: Boolean(snapItem && snapItem.resolvedId !== original.id),
        });
      } else {
        notices.push({
          ref,
          status: "current",
          resolvedMomentId: original.id,
          resolvedTitle: original.title || original.originalFilename,
          changedSinceLastSnapshot: false,
        });
      }
      continue;
    }

    if (ref.kind === "selection") {
      const sel = selectionById.get(ref.targetId);
      if (!sel) {
        notices.push({
          ref,
          status: "missing",
          previousMomentId: ref.targetId,
          reason: "Saved excerpt/selection is no longer present.",
          changedSinceLastSnapshot: Boolean(snapItem),
        });
        continue;
      }
      const source = momentById.get(sel.momentId);
      const anchorCheck = resolveSelectionAnchor(sel, source, state.context.revision);
      notices.push({
        ref,
        status: anchorCheck.status === "valid" ? "current" : "stale_selection",
        resolvedMomentId: sel.momentId,
        resolvedTitle: sel.label || sel.excerpt,
        reason: anchorCheck.warning,
        changedSinceLastSnapshot: Boolean(snapItem && snapItem.assetHash !== sel.assetHash),
      });
      continue;
    }

    if (ref.kind === "decision") {
      const decision = decisionById.get(ref.targetId);
      if (!decision || decision.withdrawn) {
        notices.push({
          ref,
          status: "missing",
          previousMomentId: ref.targetId,
          reason: decision?.withdrawn
            ? `Decision ${decision.code} was withdrawn.`
            : "Decision is no longer present.",
          changedSinceLastSnapshot: Boolean(snapItem),
        });
      } else {
        notices.push({
          ref,
          status: "current",
          resolvedMomentId: decision.id,
          resolvedTitle: decision.code,
          changedSinceLastSnapshot: Boolean(snapItem && snapItem.summary !== decision.text),
        });
      }
    }
  }

  const missingCount = notices.filter((n) => n.status === "missing").length;
  const newerApprovedCount = notices.filter(
    (n) => n.status === "newer_approved_available",
  ).length;
  const hasUpdates = notices.some(
    (n) =>
      n.status === "upgraded" ||
      n.status === "newer_approved_available" ||
      n.status === "missing" ||
      n.status === "stale_selection" ||
      n.changedSinceLastSnapshot,
  );

  return {
    preparationId: prep.id,
    lastSnapshot,
    notices,
    hasUpdates,
    missingCount,
    newerApprovedCount,
  };
}
