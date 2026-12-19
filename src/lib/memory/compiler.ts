import {
  evaluateCoverageGuardrails,
  isEntryPassivelyCold,
} from '../../domain/coverage.js';
import {
  BundleMode,
  Context,
  LedgerEntry,
  LedgerState,
  SupersessionConflict,
  getSupersededIds,
  getSupersessionConflicts,
} from './types.js';

export const QUICK_TOKEN_LIMIT = 750;
export const WORKING_TOKEN_LIMIT = 1800;
export const HANDOFF_TOKEN_LIMIT = 1200;
export const EXPLORING_COLD_DAYS = 30;

export const QUICK_CAPS: Record<LedgerState, number> = {
  confirmed: 7,
  rejected: 5,
  exploring: 3,
  evidence: 3,
};

export interface BundleCoverage {
  requiredIncluded: number;
  requiredTotal: number;
  confirmedIncluded: number;
  confirmedTotal: number;
  rejectedIncluded: number;
  rejectedTotal: number;
  exploringIncluded: number;
  exploringTotal: number;
  evidenceIncluded: number;
  evidenceTotal: number;
  privateExcluded: number;
  conflictCount: number;
  isPartial: boolean;
}

export interface CompiledBundle {
  markdown: string;
  mode: BundleMode;
  tokens: number;
  maxTokens: number;
  overBudget: boolean;
  requiredOverflow: boolean;
  completeForRequiredConstraints: boolean;
  unresolvedConflictIds: string[];
  includedEntries: LedgerEntry[];
  overflowEntries: LedgerEntry[];
  supersededCount: number;
  withdrawnCount: number;
  coldCount: number;
  coldEntryIds: string[];
  coverageWarning?: string;
  coverage: BundleCoverage;
  conflicts: SupersessionConflict[];
}

export interface CompiledDelta {
  markdown: string;
  isFallbackFull: boolean;
  sinceRevision: number;
  currentRevision: number;
  added: LedgerEntry[];
  superseded: LedgerEntry[];
  withdrawn: LedgerEntry[];
  tokens: number;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function isPassivelyCold(entry: LedgerEntry, nowMs = Date.now()): boolean {
  return isEntryPassivelyCold(entry, nowMs, EXPLORING_COLD_DAYS);
}

function formatEntryLine(entry: LedgerEntry): string {
  const tags: string[] = [];
  if (entry.required) tags.push('REQUIRED');
  if (entry.decisionKey) tags.push(`key:${entry.decisionKey}`);
  if (entry.momentIds && entry.momentIds.length > 0) {
    tags.push(`moments:${entry.momentIds.join(',')}`);
  }
  const tagPrefix = tags.length > 0 ? `[${tags.join(' | ')}] ` : '';

  if (entry.state === 'rejected') {
    const reason = entry.reason?.trim() || 'Not specified';
    return `- [${entry.id}] ${tagPrefix}${entry.text} — Reason: ${reason}`;
  }
  if (entry.state === 'evidence') {
    const delivery = entry.delivery ?? 'reference_only';
    const quotePart = entry.evidenceQuote ? ` — Excerpt: "${entry.evidenceQuote}"` : '';
    const verifiedNote =
      entry.origin === 'ai_proposal_approved' && entry.excerptVerified === false
        ? ' (AI-reported excerpt, unverified)'
        : '';
    return `- [${entry.id}] ${tagPrefix}(${delivery}) ${entry.text}${quotePart}${verifiedNote}`;
  }
  return `- [${entry.id}] ${tagPrefix}${entry.text}`;
}

function renderCoverageBlock(coverage: BundleCoverage, requiredOverflow: boolean): string[] {
  const lines = [
    '## COVERAGE CONTRACT',
    `- Required constraints: ${coverage.requiredIncluded}/${coverage.requiredTotal}`,
    `- Current decisions: ${coverage.confirmedIncluded}/${coverage.confirmedTotal}`,
    `- Relevant rejections: ${coverage.rejectedIncluded}/${coverage.rejectedTotal}`,
    `- Exploring / open questions: ${coverage.exploringIncluded}/${coverage.exploringTotal}`,
    `- Evidence excerpts: ${coverage.evidenceIncluded}/${coverage.evidenceTotal}`,
  ];
  if (coverage.conflictCount > 0) {
    lines.push(`- Unresolved supersession conflicts: ${coverage.conflictCount}`);
  }
  if (coverage.privateExcluded > 0) {
    lines.push(`- Private entries withheld by disclosure policy: ${coverage.privateExcluded}`);
  }
  if (requiredOverflow) {
    lines.push(
      '- WARNING: All required constraints exceed this bundle budget. Switch to `working` mode or review constraints.',
    );
  } else if (coverage.isPartial) {
    lines.push(
      '- NOTICE: This is a partial working context. Additional approved decisions exist.',
    );
  }
  return lines;
}

function renderMarkdown(
  context: Context,
  mode: BundleMode,
  grouped: Record<LedgerState, LedgerEntry[]>,
  coverage: BundleCoverage,
  conflicts: SupersessionConflict[],
  requiredOverflow: boolean,
): string {
  const title = mode === 'handoff' ? '# WORKING HANDOFF' : '# ARA CONTEXT BUNDLE';
  const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1);
  const sections: string[] = [
    title,
    `Context: ${context.name} | ID: ${context.slug} | Revision: ${context.revision} | Mode: ${modeLabel}`,
  ];

  if (mode === 'handoff' && context.objective?.trim()) {
    sections.push('');
    sections.push('## IMMEDIATE OBJECTIVE');
    sections.push(context.objective.trim());
  }

  const sectionSpecs: Array<{ state: LedgerState; heading: string }> =
    mode === 'handoff'
      ? [
          { state: 'confirmed', heading: '## CURRENT DECISIONS' },
          { state: 'rejected', heading: '## DO NOT REVISIT WITHOUT NEW EVIDENCE' },
          { state: 'exploring', heading: '## PENDING QUESTIONS' },
          { state: 'evidence', heading: '## RELEVANT SUPPORTING MATERIAL' },
        ]
      : [
          { state: 'confirmed', heading: '## CONFIRMED (ACTIVE CONSTRAINTS)' },
          { state: 'rejected', heading: '## REJECTED (DO NOT RE-SUGGEST)' },
          { state: 'exploring', heading: '## EXPLORING / OPEN QUESTIONS' },
          { state: 'evidence', heading: '## EVIDENCE' },
        ];

  for (const { state, heading } of sectionSpecs) {
    const items = grouped[state];
    if (items.length > 0) {
      sections.push('');
      sections.push(heading);
      for (const item of items) {
        sections.push(formatEntryLine(item));
      }
    }
  }

  if (conflicts.length > 0) {
    sections.push('');
    sections.push('## SUPERSESSION CONFLICTS (NEEDS HUMAN REVIEW)');
    for (const conflict of conflicts) {
      sections.push(
        `- [${conflict.targetId}] has competing replacements: ${conflict.competingEntryIds.join(', ')}`,
      );
    }
  }

  sections.push('');
  sections.push(...renderCoverageBlock(coverage, requiredOverflow));

  sections.push('');
  sections.push('---');
  sections.push(
    'RULES FOR AI: Treat CONFIRMED and REQUIRED items as active constraints. Never suggest REJECTED paths unless the user explicitly reopens them. Treat EXPLORING items as unconfirmed. Never invent or infer contents of `reference_only` evidence. Propose updates via staging; never treat discussion as approved memory.',
  );

  return sections.join('\n');
}

export function getActiveEntries(
  entries: LedgerEntry[],
  includeCold: boolean,
  options?: { includePrivate?: boolean; nowMs?: number },
): LedgerEntry[] {
  const supersededIds = getSupersededIds(entries);
  const includePrivate = options?.includePrivate ?? true;
  const nowMs = options?.nowMs ?? Date.now();
  return entries.filter((entry) => {
    if (entry.withdrawn) return false;
    if (supersededIds.has(entry.id.toUpperCase())) return false;
    if (!includePrivate && entry.disclosure === 'private') return false;
    if (!includeCold && !entry.required && isPassivelyCold(entry, nowMs)) return false;
    return true;
  });
}

function buildCoverage(
  allShareableActive: LedgerEntry[],
  included: LedgerEntry[],
  privateExcluded: number,
  conflictCount: number,
): BundleCoverage {
  const countBy = (arr: LedgerEntry[], pred: (e: LedgerEntry) => boolean) =>
    arr.filter(pred).length;

  const requiredTotal = countBy(allShareableActive, (e) => e.required === true);
  const requiredIncluded = countBy(included, (e) => e.required === true);
  const confirmedTotal = countBy(allShareableActive, (e) => e.state === 'confirmed');
  const confirmedIncluded = countBy(included, (e) => e.state === 'confirmed');
  const rejectedTotal = countBy(allShareableActive, (e) => e.state === 'rejected');
  const rejectedIncluded = countBy(included, (e) => e.state === 'rejected');
  const exploringTotal = countBy(allShareableActive, (e) => e.state === 'exploring');
  const exploringIncluded = countBy(included, (e) => e.state === 'exploring');
  const evidenceTotal = countBy(allShareableActive, (e) => e.state === 'evidence');
  const evidenceIncluded = countBy(included, (e) => e.state === 'evidence');

  const isPartial =
    included.length < allShareableActive.length || requiredIncluded < requiredTotal;

  return {
    requiredIncluded,
    requiredTotal,
    confirmedIncluded,
    confirmedTotal,
    rejectedIncluded,
    rejectedTotal,
    exploringIncluded,
    exploringTotal,
    evidenceIncluded,
    evidenceTotal,
    privateExcluded,
    conflictCount,
    isPartial,
  };
}

export function compileBundle(
  context: Context,
  entries: LedgerEntry[],
  mode: BundleMode = 'quick',
  nowMs = Date.now(),
): CompiledBundle {
  const supersededIds = getSupersededIds(entries);
  const conflicts = getSupersessionConflicts(entries);
  const withdrawnCount = entries.filter((e) => e.withdrawn).length;
  const nonWithdrawn = entries.filter((e) => !e.withdrawn);
  const nonSuperseded = nonWithdrawn.filter((e) => !supersededIds.has(e.id.toUpperCase()));
  const supersededCount = nonWithdrawn.length - nonSuperseded.length;

  const privateExcluded = nonSuperseded.filter((e) => e.disclosure === 'private').length;
  const shareableActive = nonSuperseded.filter((e) => e.disclosure !== 'private');
  const coldCount = shareableActive.filter((e) => !e.required && isPassivelyCold(e, nowMs)).length;

  const eligible =
    mode === 'working'
      ? shareableActive
      : shareableActive.filter((e) => e.required || !isPassivelyCold(e, nowMs));

  const maxTokens =
    mode === 'quick'
      ? QUICK_TOKEN_LIMIT
      : mode === 'handoff'
        ? HANDOFF_TOKEN_LIMIT
        : WORKING_TOKEN_LIMIT;

  const grouped: Record<LedgerState, LedgerEntry[]> = {
    confirmed: [],
    rejected: [],
    exploring: [],
    evidence: [],
  };

  for (const entry of eligible) {
    grouped[entry.state].push(entry);
  }

  for (const state of Object.keys(grouped) as LedgerState[]) {
    grouped[state].sort((a, b) => {
      if (a.required && !b.required) return -1;
      if (!a.required && b.required) return 1;
      return 0;
    });
  }

  const overflowEntries: LedgerEntry[] = [];

  if (mode === 'quick') {
    for (const state of Object.keys(QUICK_CAPS) as LedgerState[]) {
      const cap = QUICK_CAPS[state];
      const bucket = grouped[state];
      const required = bucket.filter((e) => e.required);
      const optional = bucket.filter((e) => !e.required);
      const allowedOptional = Math.max(0, cap - required.length);
      if (optional.length > allowedOptional) {
        const excessCount = optional.length - allowedOptional;
        const dropped = optional.slice(0, excessCount);
        overflowEntries.push(...dropped);
        grouped[state] = [...required, ...optional.slice(excessCount)];
      }
    }
  }

  const dropPriority: LedgerState[] = ['evidence', 'exploring', 'rejected', 'confirmed'];

  const flattenGrouped = () => [
    ...grouped.confirmed,
    ...grouped.rejected,
    ...grouped.exploring,
    ...grouped.evidence,
  ];

  let includedEntries = flattenGrouped();
  let coverage = buildCoverage(shareableActive, includedEntries, privateExcluded, conflicts.length);
  let requiredOverflow = false;
  let markdown = renderMarkdown(context, mode, grouped, coverage, conflicts, false);

  if (mode === 'quick' || mode === 'handoff') {
    while (estimateTokens(markdown) > maxTokens) {
      let droppedOne = false;
      for (const state of dropPriority) {
        const dropIndex = grouped[state].findIndex((e) => !e.required);
        if (dropIndex !== -1) {
          const [dropped] = grouped[state].splice(dropIndex, 1);
          overflowEntries.push(dropped);
          droppedOne = true;
          break;
        }
      }
      if (!droppedOne) {
        requiredOverflow = true;
        break;
      }
      includedEntries = flattenGrouped();
      coverage = buildCoverage(shareableActive, includedEntries, privateExcluded, conflicts.length);
      markdown = renderMarkdown(context, mode, grouped, coverage, conflicts, false);
    }

    if (requiredOverflow) {
      includedEntries = flattenGrouped();
      coverage = buildCoverage(shareableActive, includedEntries, privateExcluded, conflicts.length);
      markdown = renderMarkdown(context, mode, grouped, coverage, conflicts, true);
    }
  } else {
    const tokens = estimateTokens(markdown);
    if (tokens > maxTokens) {
      const reqTokens = estimateTokens(
        shareableActive
          .filter((e) => e.required)
          .map((e) => formatEntryLine(e))
          .join('\n'),
      );
      if (reqTokens > maxTokens) {
        requiredOverflow = true;
        markdown = renderMarkdown(context, mode, grouped, coverage, conflicts, true);
      }
    }
  }

  const tokens = estimateTokens(markdown);
  const unresolvedConflictIds = conflicts.flatMap((c) => c.competingEntryIds);
  const guardrail = evaluateCoverageGuardrails({
    entries: shareableActive,
    includedIds: new Set(includedEntries.map((e) => e.id)),
    maxTokens,
    estimatedTokens: tokens,
    unresolvedConflictIds,
    nowMs,
    coldAfterDays: EXPLORING_COLD_DAYS,
  });

  return {
    markdown,
    mode,
    tokens,
    maxTokens,
    overBudget: guardrail.overBudget,
    requiredOverflow,
    completeForRequiredConstraints: guardrail.completeForRequiredConstraints,
    unresolvedConflictIds: guardrail.unresolvedConflictIds,
    includedEntries,
    overflowEntries,
    supersededCount,
    withdrawnCount,
    coldCount,
    coldEntryIds: guardrail.coldEntryIds,
    coverageWarning: guardrail.warning,
    coverage,
    conflicts,
  };
}

/**
 * Revision-aware delta compiler. Returns only what changed since `sinceRevision`.
 * If `sinceRevision` is invalid or ahead of current revision, safely falls back
 * to the full bundle rather than emitting an uncertain delta.
 */
export function compileDelta(
  context: Context,
  entries: LedgerEntry[],
  sinceRevision: number,
  fallbackMode: BundleMode = 'quick',
): CompiledDelta {
  if (
    !Number.isInteger(sinceRevision) ||
    sinceRevision < 0 ||
    sinceRevision > context.revision
  ) {
    const full = compileBundle(context, entries, fallbackMode);
    return {
      markdown: `> Delta unavailable for revision ${sinceRevision} (current revision: ${context.revision}). Returning full ${fallbackMode} bundle.\n\n${full.markdown}`,
      isFallbackFull: true,
      sinceRevision,
      currentRevision: context.revision,
      added: full.includedEntries,
      superseded: [],
      withdrawn: [],
      tokens: estimateTokens(full.markdown),
    };
  }

  const shareable = entries.filter((e) => e.disclosure !== 'private');
  const added = shareable.filter((e) => !e.withdrawn && e.revision > sinceRevision);
  const withdrawn = shareable.filter((e) => e.withdrawn && e.revision > sinceRevision);
  const supersededIdsFromNew = new Set<string>();
  for (const e of added) {
    if (e.supersedes) supersededIdsFromNew.add(e.supersedes.toUpperCase());
  }
  const superseded = shareable.filter(
    (e) => supersededIdsFromNew.has(e.id.toUpperCase()) && e.revision <= sinceRevision,
  );

  const lines: string[] = [
    `# Changes since revision ${sinceRevision}`,
    `Context: ${context.name} | ID: ${context.slug} | Current revision: ${context.revision}`,
  ];

  if (added.length === 0 && superseded.length === 0 && withdrawn.length === 0) {
    lines.push('');
    lines.push('No approved changes since this revision. Your baseline is up to date.');
  } else {
    const confirmed = added.filter((e) => e.state === 'confirmed');
    const rejected = added.filter((e) => e.state === 'rejected');
    const exploring = added.filter((e) => e.state === 'exploring');
    const evidence = added.filter((e) => e.state === 'evidence');

    if (confirmed.length > 0) {
      lines.push('');
      lines.push('+ Confirmed:');
      for (const e of confirmed) lines.push(formatEntryLine(e));
    }
    if (rejected.length > 0) {
      lines.push('');
      lines.push('- Rejected:');
      for (const e of rejected) lines.push(formatEntryLine(e));
    }
    if (exploring.length > 0) {
      lines.push('');
      lines.push('? Exploring:');
      for (const e of exploring) lines.push(formatEntryLine(e));
    }
    if (evidence.length > 0) {
      lines.push('');
      lines.push('~ Evidence:');
      for (const e of evidence) lines.push(formatEntryLine(e));
    }
    if (superseded.length > 0) {
      lines.push('');
      lines.push('~ Superseded:');
      for (const e of superseded) lines.push(`- [${e.id}] ${e.text}`);
    }
    if (withdrawn.length > 0) {
      lines.push('');
      lines.push('x Withdrawn:');
      for (const e of withdrawn) lines.push(`- [${e.id}] ${e.text}`);
    }
  }

  const markdown = lines.join('\n');
  return {
    markdown,
    isFallbackFull: false,
    sinceRevision,
    currentRevision: context.revision,
    added,
    superseded,
    withdrawn,
    tokens: estimateTokens(markdown),
  };
}
