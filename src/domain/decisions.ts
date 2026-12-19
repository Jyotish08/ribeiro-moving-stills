import {
  createDomainId,
  type DecisionSource,
  type EvidenceDelivery,
  type Id,
  type LedgerEntry,
  type LedgerState,
  type Visibility,
} from "./types.js";

export const STATE_PREFIX: Record<LedgerState, string> = {
  confirmed: "D",
  rejected: "R",
  exploring: "Q",
  evidence: "E",
};

export interface CreateLedgerEntryInput {
  contextId: Id;
  state: LedgerState;
  text: string;
  reason?: string;
  evidenceQuote?: string;
  delivery?: EvidenceDelivery;
  supersedes?: string;
  cold?: boolean;
  required?: boolean;
  decisionKey?: string;
  structuredValue?: string;
  relatedMomentIds?: Id[];
  relatedSelectionIds?: Id[];
  visibility?: Visibility;
  source?: DecisionSource;
  code?: string;
  extensions?: Record<string, unknown>;
}

export function getNextDecisionCode(entries: LedgerEntry[], state: LedgerState): string {
  const prefix = STATE_PREFIX[state];
  let maxNum = 0;
  for (const e of entries) {
    if (e.code.startsWith(prefix)) {
      const n = parseInt(e.code.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(2, "0")}`;
}

export function normalizeDecisionKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function validateLedgerEntryInput(input: {
  state: LedgerState;
  text: string;
  reason?: string;
  source?: DecisionSource;
}): void {
  const trimmedText = input.text.trim();
  if (!trimmedText) {
    throw new Error("Decision or note text cannot be empty.");
  }
  if (input.state === "rejected") {
    const reason = input.reason?.trim() ?? "";
    if (reason.length < 3) {
      throw new Error("Rejected decisions require a meaningful reason.");
    }
  }
  if (input.source?.kind === "ai_proposal_approved" && !input.source.approvedAt) {
    throw new Error("AI-proposed decisions require explicit human approval before committing.");
  }
}

export function createLedgerEntry(
  existing: LedgerEntry[],
  input: CreateLedgerEntryInput,
  revision: number,
  now = new Date().toISOString(),
): LedgerEntry {
  const source: DecisionSource = input.source ?? {
    kind: "user",
    approvedAt: now,
  };
  validateLedgerEntryInput({
    state: input.state,
    text: input.text,
    reason: input.reason,
    source,
  });

  const code = input.code?.trim().toUpperCase() || getNextDecisionCode(existing, input.state);

  return {
    id: createDomainId("dec"),
    contextId: input.contextId,
    code,
    state: input.state,
    text: input.text.trim(),
    ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
    ...(input.evidenceQuote?.trim() ? { evidenceQuote: input.evidenceQuote.trim() } : {}),
    ...(input.state === "evidence" ? { delivery: input.delivery ?? "reference_only" } : {}),
    ...(input.supersedes?.trim() ? { supersedes: input.supersedes.trim().toUpperCase() } : {}),
    ...(input.cold !== undefined ? { cold: input.cold } : {}),
    ...(input.required ? { required: true } : {}),
    ...(input.decisionKey?.trim() ? { decisionKey: normalizeDecisionKey(input.decisionKey) } : {}),
    ...(input.structuredValue?.trim() ? { structuredValue: input.structuredValue.trim() } : {}),
    relatedMomentIds: Array.from(new Set(input.relatedMomentIds ?? [])),
    relatedSelectionIds: Array.from(new Set(input.relatedSelectionIds ?? [])),
    visibility: input.visibility ?? "summary_allowed",
    source,
    revision,
    createdAt: now,
    updatedAt: now,
    ...(input.extensions ? { extensions: input.extensions } : {}),
  };
}

/**
 * Returns every decision code ever targeted by a `supersedes` link.
 * Intentionally includes withdrawn replacements so withdrawing D02 does NOT
 * automatically resurrect D01 — reinstatement must be explicit.
 */
export function getSupersededCodes(entries: LedgerEntry[]): Set<string> {
  const set = new Set<string>();
  for (const e of entries) {
    if (e.supersedes) set.add(e.supersedes.toUpperCase());
  }
  return set;
}

export function getActiveDecisions(
  entries: LedgerEntry[],
  options?: { includePrivate?: boolean; includeCold?: boolean },
): LedgerEntry[] {
  const superseded = getSupersededCodes(entries);
  const includePrivate = options?.includePrivate ?? true;
  const includeCold = options?.includeCold ?? true;
  return entries.filter((e) => {
    if (e.withdrawn) return false;
    if (superseded.has(e.code.toUpperCase())) return false;
    if (!includePrivate && e.visibility === "private") return false;
    if (!includeCold && !e.required && e.cold === true) return false;
    return true;
  });
}
