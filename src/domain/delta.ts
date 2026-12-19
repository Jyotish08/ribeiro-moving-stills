import { getSupersededCodes } from "./decisions.js";
import type { Id, LedgerEntry, Moment, RevisionRef, WorkspaceState } from "./types.js";

export interface BundleDeltaResult {
  contextId: Id;
  contextSlug: string;
  currentRevision: number;
  sinceRevision?: number;
  isFallbackFull: boolean;
  fallbackReason?: "missing_since_revision" | "invalid_revision" | "diverged_history" | "future_revision";
  addedDecisions: LedgerEntry[];
  supersededDecisions: LedgerEntry[];
  withdrawnDecisions: LedgerEntry[];
  addedMoments: Moment[];
  markdown: string;
}

/**
 * Revision-aware bundle delta builder for WorkspaceState.
 * - Given a valid `sinceRevision` matching this Space's history, returns only
 *   accepted changes, new/superseded/withdrawn decisions, and new Moments since that revision.
 * - If `sinceRevision` is missing, invalid, from a different context (diverged),
 *   or ahead of current revision, automatically emits a complete current bundle
 *   (`isFallbackFull: true`) instead of an unusable delta.
 */
export function buildRevisionDelta(
  state: WorkspaceState,
  sinceRevision?: RevisionRef | number,
  options?: { includePrivate?: boolean },
): BundleDeltaResult {
  const includePrivate = options?.includePrivate ?? false;
  const shareableDecisions = includePrivate
    ? state.decisions
    : state.decisions.filter((d) => d.visibility !== "private");
  const shareableMoments = includePrivate
    ? state.moments
    : state.moments.filter((m) => m.visibility !== "private");

  const fullFallback = (
    reason: BundleDeltaResult["fallbackReason"],
  ): BundleDeltaResult => {
    const superseded = getSupersededCodes(state.decisions);
    const activeDecisions = shareableDecisions.filter(
      (d) => !d.withdrawn && !superseded.has(d.code.toUpperCase()),
    );
    const lines = [
      `# ${state.context.name} (Full Bundle — Revision ${state.context.revision})`,
      `Reason: returning full context (${reason?.replace(/_/g, " ")}).`,
      "",
    ];
    if (activeDecisions.length > 0) {
      lines.push("## Current Decisions");
      for (const d of activeDecisions) {
        lines.push(`- [${d.code}] (${d.state}) ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`);
      }
      lines.push("");
    }
    if (shareableMoments.length > 0) {
      lines.push("## Materials");
      for (const m of shareableMoments) {
        lines.push(`- ${m.title || m.originalFilename || m.kind}`);
      }
    }
    return {
      contextId: state.context.id,
      contextSlug: state.context.slug,
      currentRevision: state.context.revision,
      isFallbackFull: true,
      fallbackReason: reason,
      addedDecisions: activeDecisions,
      supersededDecisions: [],
      withdrawnDecisions: [],
      addedMoments: shareableMoments,
      markdown: `${lines.join("\n")}\n`,
    };
  };

  if (sinceRevision === undefined || sinceRevision === null) {
    return fullFallback("missing_since_revision");
  }

  let sinceRevNum: number;
  if (typeof sinceRevision === "number") {
    sinceRevNum = sinceRevision;
  } else {
    if (
      sinceRevision.contextId &&
      sinceRevision.contextId !== state.context.id &&
      sinceRevision.contextId !== state.context.slug
    ) {
      return fullFallback("diverged_history");
    }
    sinceRevNum = sinceRevision.revision;
  }

  if (!Number.isInteger(sinceRevNum) || sinceRevNum < 0) {
    return fullFallback("invalid_revision");
  }
  if (sinceRevNum > state.context.revision) {
    return fullFallback("future_revision");
  }

  const addedDecisions = shareableDecisions.filter(
    (d) => !d.withdrawn && d.revision > sinceRevNum,
  );
  const withdrawnDecisions = shareableDecisions.filter(
    (d) => d.withdrawn && d.revision > sinceRevNum,
  );
  const supersededCodes = new Set(
    addedDecisions
      .map((d) => d.supersedes?.toUpperCase())
      .filter((code): code is string => Boolean(code)),
  );
  const supersededDecisions = shareableDecisions.filter(
    (d) => supersededCodes.has(d.code.toUpperCase()) && d.revision <= sinceRevNum,
  );
  const addedMoments = shareableMoments.filter((m) => {
    const revRef = m.legacy?.revision;
    if (typeof revRef === "number") return revRef > sinceRevNum;
    // Compare timestamps loosely against context update only when no explicit rev
    return false;
  });

  const lines = [
    `# Changes since revision ${sinceRevNum}`,
    `Space: ${state.context.name} | ID: ${state.context.slug} | Current revision: ${state.context.revision}`,
    "",
  ];

  if (
    addedDecisions.length === 0 &&
    supersededDecisions.length === 0 &&
    withdrawnDecisions.length === 0 &&
    addedMoments.length === 0
  ) {
    lines.push("No approved changes since this revision.");
  } else {
    if (addedDecisions.length > 0) {
      lines.push("## Added / Updated Decisions");
      for (const d of addedDecisions) {
        lines.push(`- [${d.code}] (${d.state}) ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`);
      }
      lines.push("");
    }
    if (supersededDecisions.length > 0) {
      lines.push("## Superseded");
      for (const d of supersededDecisions) {
        lines.push(`- [${d.code}] ${d.text}`);
      }
      lines.push("");
    }
    if (withdrawnDecisions.length > 0) {
      lines.push("## Withdrawn");
      for (const d of withdrawnDecisions) {
        lines.push(`- [${d.code}] ${d.text}`);
      }
      lines.push("");
    }
    if (addedMoments.length > 0) {
      lines.push("## New Materials");
      for (const m of addedMoments) {
        lines.push(`- ${m.title || m.originalFilename || m.kind}`);
      }
    }
  }

  return {
    contextId: state.context.id,
    contextSlug: state.context.slug,
    currentRevision: state.context.revision,
    sinceRevision: sinceRevNum,
    isFallbackFull: false,
    addedDecisions,
    supersededDecisions,
    withdrawnDecisions,
    addedMoments,
    markdown: `${lines.join("\n")}\n`,
  };
}
