export type LedgerState = 'confirmed' | 'rejected' | 'exploring' | 'evidence';

export type EvidenceDelivery = 'excerpt_included' | 'file_attached' | 'reference_only';

export type BundleMode = 'quick' | 'working' | 'handoff';

export type DecisionOrigin = 'user' | 'ai_proposal_approved' | 'imported';

export type DisclosureLevel = 'private' | 'bundle_eligible' | 'evidence_on_request';

export interface EvidenceRef {
  momentId: string;
  title?: string;
  delivery: EvidenceDelivery;
  note?: string;
}

export interface Context {
  id: string;
  name: string;
  slug: string;
  revision: number;
  objective?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  contextId: string;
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
  origin?: DecisionOrigin;
  sourceRef?: string;
  approvedAt?: string;
  excerptVerified?: boolean;
  disclosure?: DisclosureLevel;
  withdrawn?: boolean;
  withdrawnAt?: string;
  /** Optional links to existing ARA Moments by ID (non-breaking). */
  momentIds?: string[];
  /** Optional typed evidence references to ARA Moments with delivery status. */
  evidenceRefs?: EvidenceRef[];
  createdAt: string;
  revision: number;
}

export interface NewEntryInput {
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
  origin?: DecisionOrigin;
  sourceRef?: string;
  approvedAt?: string;
  excerptVerified?: boolean;
  disclosure?: DisclosureLevel;
  momentIds?: string[];
  evidenceRefs?: EvidenceRef[];
}

export interface ContextSnapshot {
  context: Context;
  entries: LedgerEntry[];
}

export interface PendingUpdateRecord {
  pendingId: string;
  fingerprint: string;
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
  origin?: DecisionOrigin;
  sourceRef?: string;
  excerptVerified?: boolean;
  disclosure?: DisclosureLevel;
  momentIds?: string[];
  evidenceRefs?: EvidenceRef[];
  basedOnRevision?: number;
  stagedAt: string;
  source?: string;
}

export interface DeliveryReceipt {
  id: string;
  contextSlug: string;
  client: string;
  revision: number;
  mode: BundleMode | 'delta';
  sinceRevision?: number;
  includedIds: string[];
  excludedCount: number;
  requiredIncluded: number;
  requiredTotal: number;
  conflictCount: number;
  overBudget: boolean;
  timestamp: string;
}

export interface SupersessionConflict {
  targetId: string;
  competingEntryIds: string[];
}

export const STATE_PREFIX: Record<LedgerState, string> = {
  confirmed: 'D',
  rejected: 'R',
  exploring: 'Q',
  evidence: 'E',
};

export const STATE_ORDER: LedgerState[] = ['confirmed', 'rejected', 'exploring', 'evidence'];

export function slugify(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'untitled-context';
}

export function normalizeDecisionKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Returns every ID that has ever been targeted by a `supersedes` link.
 * Intentionally includes withdrawn replacements so withdrawing D12 does NOT
 * automatically resurrect D07 — reinstatement must be explicit.
 */
export function getSupersededIds(entries: LedgerEntry[]): Set<string> {
  const superseded = new Set<string>();
  for (const entry of entries) {
    if (entry.supersedes) {
      superseded.add(entry.supersedes.toUpperCase());
    }
  }
  return superseded;
}

/**
 * Detects ambiguous supersession graphs where two active (non-withdrawn) entries
 * independently claim to supersede the same target entry.
 */
export function getSupersessionConflicts(entries: LedgerEntry[]): SupersessionConflict[] {
  const byTarget = new Map<string, string[]>();
  for (const entry of entries) {
    if (entry.withdrawn || !entry.supersedes) continue;
    const target = entry.supersedes.toUpperCase();
    const list = byTarget.get(target) ?? [];
    list.push(entry.id);
    byTarget.set(target, list);
  }
  const conflicts: SupersessionConflict[] = [];
  for (const [targetId, competingEntryIds] of byTarget.entries()) {
    if (competingEntryIds.length > 1) {
      conflicts.push({ targetId, competingEntryIds });
    }
  }
  return conflicts;
}

export function getNextEntryId(entries: LedgerEntry[], state: LedgerState): string {
  const prefix = STATE_PREFIX[state];
  let maxNum = 0;
  for (const entry of entries) {
    if (entry.id.startsWith(prefix)) {
      const parsed = parseInt(entry.id.slice(prefix.length), 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  const next = maxNum + 1;
  return `${prefix}${String(next).padStart(2, '0')}`;
}
