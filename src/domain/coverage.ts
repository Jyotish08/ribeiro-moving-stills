import type { LedgerEntry } from "./types.js";

export const DEFAULT_EXPLORING_COLD_DAYS = 30;

export interface MinimalLedgerEntry {
  id: string;
  state: string;
  required?: boolean;
  cold?: boolean;
  createdAt: string;
  withdrawn?: boolean;
  supersedes?: string;
}

export interface CoverageGuardrailInput<T extends MinimalLedgerEntry> {
  entries: T[];
  includedIds: Set<string>;
  maxTokens: number;
  estimatedTokens: number;
  unresolvedConflictIds: string[];
  nowMs?: number;
  coldAfterDays?: number;
}

export interface CoverageGuardrailResult<T extends MinimalLedgerEntry> {
  completeForRequiredConstraints: boolean;
  missingRequired: T[];
  overflowCount: number;
  overBudget: boolean;
  unresolvedConflictIds: string[];
  coldEntryIds: string[];
  warning?: string;
}

/**
 * Passive cooling rule: stale `exploring` items older than `coldAfterDays`
 * (default 30 days) move into Cold History unless explicitly pinned (`cold === false`)
 * or marked `required`. Cold entries remain searchable and recoverable.
 */
export function isEntryPassivelyCold(
  entry: Pick<MinimalLedgerEntry, "state" | "cold" | "required" | "createdAt">,
  nowMs = Date.now(),
  coldAfterDays = DEFAULT_EXPLORING_COLD_DAYS,
): boolean {
  if (entry.required) return false;
  if (entry.cold === true) return true;
  if (entry.cold === false) return false;
  if (entry.state === "exploring") {
    const createdMs = Date.parse(entry.createdAt);
    if (!Number.isNaN(createdMs)) {
      const ageDays = (nowMs - createdMs) / (1000 * 60 * 60 * 24);
      if (ageDays >= coldAfterDays) return true;
    }
  }
  return false;
}

/**
 * Returns Cold History IDs from a set of entries.
 */
export function getColdHistoryEntries<T extends MinimalLedgerEntry>(
  entries: T[],
  nowMs = Date.now(),
  coldAfterDays = DEFAULT_EXPLORING_COLD_DAYS,
): T[] {
  return entries.filter(
    (entry) => !entry.withdrawn && isEntryPassivelyCold(entry, nowMs, coldAfterDays),
  );
}

/**
 * Enforces compiler budget and required-constraint guardrails.
 * Guarantees required constraints are never silently dropped: surfaces
 * `completeForRequiredConstraints: false` and an explicit warning when any
 * required constraint cannot fit or is excluded.
 */
export function evaluateCoverageGuardrails<T extends MinimalLedgerEntry>(
  input: CoverageGuardrailInput<T>,
): CoverageGuardrailResult<T> {
  const nowMs = input.nowMs ?? Date.now();
  const coldAfterDays = input.coldAfterDays ?? DEFAULT_EXPLORING_COLD_DAYS;

  const missingRequired = input.entries.filter(
    (e) => e.required === true && !e.withdrawn && !input.includedIds.has(e.id),
  );
  const completeForRequiredConstraints = missingRequired.length === 0;
  const overBudget = input.estimatedTokens > input.maxTokens;
  const overflowCount = Math.max(0, input.entries.length - input.includedIds.size);
  const coldEntryIds = input.entries
    .filter((e) => !e.withdrawn && isEntryPassivelyCold(e, nowMs, coldAfterDays))
    .map((e) => e.id);

  let warning: string | undefined;
  if (!completeForRequiredConstraints) {
    warning = `Incomplete coverage: ${missingRequired.length} required constraint(s) were not included. Expand the budget or review required items before sharing.`;
  } else if (overBudget) {
    warning = `Required constraints exceed the ${input.maxTokens}-token budget (${input.estimatedTokens} tokens). No required constraint was dropped; review or switch to working mode.`;
  }

  return {
    completeForRequiredConstraints,
    missingRequired,
    overflowCount,
    overBudget,
    unresolvedConflictIds: [...input.unresolvedConflictIds],
    coldEntryIds,
    warning,
  };
}

/**
 * Helper to wake up a Cold History entry without mutating the original record.
 */
export function reviveColdEntry(entry: LedgerEntry, now = new Date().toISOString()): LedgerEntry {
  return {
    ...entry,
    cold: false,
    updatedAt: now,
  };
}
