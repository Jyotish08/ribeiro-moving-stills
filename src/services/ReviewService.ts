import {
  getColdHistoryEntries,
  DEFAULT_EXPLORING_COLD_DAYS,
} from "../domain/coverage";
import { getSupersededCodes } from "../domain/decisions";
import {
  detectDecisionKeyConflicts,
  type DecisionKeyConflict,
} from "../domain/decisionKeys";
import type { Id, LedgerEntry, WorkspaceState } from "../domain/types";

export interface SupersessionIssue {
  targetCode: string;
  competingEntryIds: Id[];
  competingCodes: string[];
}

export interface ReviewSummary {
  conflicts: DecisionKeyConflict[];
  supersessionIssues: SupersessionIssue[];
  coldEntries: LedgerEntry[];
  withdrawnEntries: LedgerEntry[];
  supersededCodes: string[];
  requiredMissingReason: LedgerEntry[];
}

/**
 * Normalizes text for exact duplicate suppression across active decisions.
 */
export function normalizeForDuplicateCheck(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?'"`()[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Unified review service for duplicate suppression, structured-value conflicts,
 * supersession chains, withdrawal integrity (never resurrecting superseded entries),
 * and passive cooling of stale explorations.
 */
export class ReviewService {
  /**
   * Returns true if a proposed entry is an exact duplicate of an active entry
   * (internal no-op suppression).
   */
  isExactDuplicate(
    entries: LedgerEntry[],
    candidate: { state: LedgerEntry["state"]; text: string; supersedes?: string },
  ): LedgerEntry | undefined {
    if (candidate.supersedes) return undefined;
    const superseded = getSupersededCodes(entries);
    const targetNorm = normalizeForDuplicateCheck(candidate.text);
    return entries.find(
      (e) =>
        !e.withdrawn &&
        !superseded.has(e.code.toUpperCase()) &&
        e.state === candidate.state &&
        normalizeForDuplicateCheck(e.text) === targetNorm,
    );
  }

  /**
   * Detects ambiguous supersession graphs where two active entries claim
   * to supersede the same target code.
   */
  findSupersessionIssues(entries: LedgerEntry[]): SupersessionIssue[] {
    const byTarget = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      if (e.withdrawn || !e.supersedes) continue;
      const code = e.supersedes.toUpperCase();
      const list = byTarget.get(code) ?? [];
      list.push(e);
      byTarget.set(code, list);
    }
    const issues: SupersessionIssue[] = [];
    for (const [targetCode, list] of byTarget.entries()) {
      if (list.length > 1) {
        issues.push({
          targetCode,
          competingEntryIds: list.map((e) => e.id),
          competingCodes: list.map((e) => e.code),
        });
      }
    }
    return issues;
  }

  /**
   * Computes a full review snapshot for a Space without mutating any entries.
   * Ensures withdrawn replacements NEVER resurrect superseded entries.
   */
  inspectSpace(
    state: WorkspaceState,
    nowMs = Date.now(),
    coldAfterDays = DEFAULT_EXPLORING_COLD_DAYS,
  ): ReviewSummary {
    const conflicts = detectDecisionKeyConflicts(state.decisions);
    const supersessionIssues = this.findSupersessionIssues(state.decisions);
    const supersededSet = getSupersededCodes(state.decisions);
    const withdrawnEntries = state.decisions.filter((e) => e.withdrawn);
    const coldEntries = getColdHistoryEntries(
      state.decisions.filter((e) => !supersededSet.has(e.code.toUpperCase())),
      nowMs,
      coldAfterDays,
    );
    const requiredMissingReason = state.decisions.filter(
      (e) => !e.withdrawn && e.state === "rejected" && !e.reason?.trim(),
    );

    return {
      conflicts,
      supersessionIssues,
      coldEntries,
      withdrawnEntries,
      supersededCodes: Array.from(supersededSet),
      requiredMissingReason,
    };
  }
}
