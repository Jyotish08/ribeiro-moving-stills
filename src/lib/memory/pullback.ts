import { areStructuredValuesConflicting } from '../../domain/decisionKeys.js';
import {
  Context,
  DecisionOrigin,
  EvidenceDelivery,
  LedgerEntry,
  LedgerState,
  normalizeDecisionKey,
} from './types.js';
import { getActiveEntries } from './compiler.js';

export type DiffBucket = 'add' | 'supersede' | 'conflict' | 'duplicate';
export type DiffDisplayBucket = 'new' | 'changed' | 'needs_checking' | 'duplicate';

export const DIFF_BUCKET_LABEL: Record<DiffBucket, string> = {
  add: 'New',
  supersede: 'Changed',
  conflict: 'Needs checking',
  duplicate: 'Already recorded',
};

export interface DraftUpdateItem {
  tempId: string;
  selected: boolean;
  state: LedgerState;
  text: string;
  reason?: string;
  evidenceQuote?: string;
  delivery?: EvidenceDelivery;
  supersedes?: string;
  required?: boolean;
  decisionKey?: string;
  structuredValue?: string;
  origin?: DecisionOrigin;
  sourceRef?: string;
  excerptVerified?: boolean;
  basedOnRevision?: number;
}

export interface ParsedUpdateResult {
  items: DraftUpdateItem[];
  parsedContextSlug?: string;
  baseRevision?: number;
  revisionMismatch: boolean;
  slugMismatch: boolean;
  usedFallback: boolean;
  warnings: string[];
}

export interface ClassifiedDiffItem {
  item: DraftUpdateItem;
  bucket: DiffBucket;
  supersededEntry?: LedgerEntry;
  conflictEntry?: LedgerEntry;
  duplicateEntry?: LedgerEntry;
  similarityScore?: number;
  conflictReasons: string[];
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by', 'for',
  'with', 'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after',
  'above', 'below', 'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under',
  'again', 'further', 'once', 'here', 'there', 'where', 'why', 'how', 'all', 'any', 'both',
  'each', 'few', 'more', 'most', 'other', 'some', 'such', 'nor', 'only', 'own',
  'same', 'so', 'than', 'too', 'very', 'can', 'will', 'just', 'should', 'now', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'of',
  'as', 'this', 'that', 'these', 'those', 'it', 'its', 'we', 'our', 'you', 'your', 'they',
  'their', 'use', 'using',
]);

const CONTRADICTION_PAIRS: Array<[RegExp, RegExp, string]> = [
  [/\bmust not\b|\bdo not\b|\bdon't\b|\bnever\b/, /\bmust\b|\balways\b/, 'negation vs mandate'],
  [/\bexclude\b|\bomit\b|\bavoid\b/, /\binclude\b|\brequire\b/, 'exclude vs include'],
  [/\bprohibit\w*\b|\bforbid\w*\b|\bdisallow\w*\b/, /\ballow\w*\b|\bpermit\w*\b/, 'prohibit vs allow'],
  [/\bonly\b/, /\ball\b|\beveryone\b|\buniversal\b/, 'narrow vs universal scope'],
  [/\bdecrease\b|\breduce\b|\blower\b/, /\bincrease\b|\braise\b|\bhigher\b/, 'decrease vs increase'],
];

export function generateUpdatePrompt(context: Context, entries: LedgerEntry[]): string {
  const active = getActiveEntries(entries, false);
  const activeList =
    active.length > 0
      ? active
          .map((e) => {
            const keyPart = e.decisionKey ? ` [key:${e.decisionKey}]` : '';
            const reqPart = e.required ? ' [REQUIRED]' : '';
            return `- [${e.id}] (${e.state})${reqPart}${keyPart} ${e.text}`;
          })
          .join('\n')
      : '(none yet)';

  const existingKeys = Array.from(
    new Set(active.map((e) => e.decisionKey).filter((k): k is string => Boolean(k))),
  );
  const keySection =
    existingKeys.length > 0
      ? `\nExisting decision keys (reuse when referring to the same subject):\n${existingKeys.map((k) => `- ${k}`).join('\n')}\n`
      : '';

  return [
    'Review our conversation and output ONLY a valid JSON object matching this exact schema (no prose before or after):',
    '{',
    `  "context": "${context.slug}",`,
    `  "baseRevision": ${context.revision},`,
    '  "updates": [',
    '    {',
    '      "state": "confirmed | rejected | exploring | evidence",',
    '      "text": "concise single-claim statement",',
    '      "decisionKey": "optional canonical subject key like product.audience",',
    '      "structuredValue": "optional normalized value like 500-usd or 1500-words",',
    '      "required": false,',
    '      "reason": "required if rejected",',
    '      "evidenceQuote": "optional verbatim quote",',
    '      "delivery": "excerpt_included | file_attached | reference_only",',
    '      "supersedes": "optional existing ID like D02"',
    '    }',
    '  ]',
    '}',
    '',
    'Active IDs in current context:',
    activeList,
    keySection,
    'STRICT RULES:',
    '- Extract ONLY decisions explicitly accepted or rejected by the user. Do NOT treat your own unapproved suggestions as confirmed. Omit general chat noise.',
    '- Include "reason" for every "rejected" item.',
    '- Include "supersedes" with the exact existing ID whenever an update replaces or revises an active item above.',
    '- Reuse an existing "decisionKey" whenever the update addresses the same subject.',
    '- If there are no new durable decisions, return `"updates": []`.',
  ].join('\n');
}

export function normalizeExactText(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?'"`()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTokens(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
  return new Set(cleaned);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function computeProposalFingerprint(item: {
  state: LedgerState;
  text: string;
  decisionKey?: string;
  supersedes?: string;
  structuredValue?: string;
}): string {
  const parts = [
    item.state,
    normalizeExactText(item.text),
    item.decisionKey ? normalizeDecisionKey(item.decisionKey) : '',
    item.supersedes ? item.supersedes.trim().toUpperCase() : '',
    item.structuredValue ? item.structuredValue.trim().toLowerCase() : '',
  ];
  return parts.join('|');
}

function detectContradictionMarker(a: string, b: string): string | null {
  const lowerA = a.toLowerCase();
  const lowerB = b.toLowerCase();
  for (const [pat1, pat2, label] of CONTRADICTION_PAIRS) {
    if ((pat1.test(lowerA) && pat2.test(lowerB)) || (pat2.test(lowerA) && pat1.test(lowerB))) {
      return label;
    }
  }
  return null;
}

function stripCodeFences(raw: string): string {
  const fenceMatch = raw.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  return raw.trim();
}

function extractFirstJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

function normalizeState(rawState: unknown): LedgerState {
  if (typeof rawState === 'string') {
    const lower = rawState.trim().toLowerCase();
    if (lower === 'confirmed' || lower === 'decision' || lower === 'accepted') return 'confirmed';
    if (lower === 'rejected' || lower === 'reject') return 'rejected';
    if (lower === 'exploring' || lower === 'open' || lower === 'question') return 'exploring';
    if (lower === 'evidence' || lower === 'source') return 'evidence';
  }
  return 'exploring';
}

function normalizeDelivery(rawDelivery: unknown): EvidenceDelivery {
  if (
    rawDelivery === 'excerpt_included' ||
    rawDelivery === 'file_attached' ||
    rawDelivery === 'reference_only'
  ) {
    return rawDelivery;
  }
  return 'reference_only';
}

function fallbackParseLines(raw: string): DraftUpdateItem[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      if (line.startsWith('```')) return false;
      if (/^[{}\[\],]+$/.test(line)) return false;
      return true;
    });

  return lines.map((line, index) => {
    const cleaned = line
      .replace(/^[-*•]\s+/, '')
      .replace(/^\d+[.)]\s+/, '')
      .trim();

    let state: LedgerState = 'exploring';
    let text = cleaned;
    let reason: string | undefined;

    const prefixMatch = cleaned.match(/^(confirmed|rejected|exploring|evidence)\s*:\s*(.+)$/i);
    if (prefixMatch) {
      state = normalizeState(prefixMatch[1]);
      text = prefixMatch[2].trim();
    }

    if (state === 'rejected') {
      const reasonMatch = text.match(/^(.+?)\s*(?:—|--|-)\s*reason\s*:\s*(.+)$/i);
      if (reasonMatch) {
        text = reasonMatch[1].trim();
        reason = reasonMatch[2].trim();
      }
    }

    return {
      tempId: `draft_${index + 1}`,
      selected: true,
      state,
      text,
      origin: 'ai_proposal_approved',
      excerptVerified: false,
      ...(reason ? { reason } : {}),
    };
  });
}

export function parseAIUpdate(raw: string, currentContext: Context): ParsedUpdateResult {
  const warnings: string[] = [];
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      items: [],
      revisionMismatch: false,
      slugMismatch: false,
      usedFallback: false,
      warnings: ['Paste AI output above to parse updates.'],
    };
  }

  const unfenced = stripCodeFences(trimmed);
  const candidateJson = extractFirstJsonObject(unfenced) ?? extractFirstJsonObject(trimmed);

  if (candidateJson) {
    try {
      const parsed = JSON.parse(candidateJson) as Record<string, unknown>;
      const rawUpdates = Array.isArray(parsed.updates) ? parsed.updates : null;

      if (rawUpdates) {
        const parsedContextSlug =
          typeof parsed.context === 'string' ? parsed.context.trim() : undefined;
        const baseRevision =
          typeof parsed.baseRevision === 'number'
            ? parsed.baseRevision
            : typeof parsed.baseRevision === 'string' && !Number.isNaN(Number(parsed.baseRevision))
              ? Number(parsed.baseRevision)
              : undefined;

        const revisionMismatch =
          typeof baseRevision === 'number' && baseRevision !== currentContext.revision;
        const slugMismatch =
          Boolean(parsedContextSlug) && parsedContextSlug !== currentContext.slug;

        if (revisionMismatch) {
          warnings.push(
            `Revision mismatch: AI based this on REV ${baseRevision}, but context is at REV ${currentContext.revision}.`,
          );
        }
        if (slugMismatch) {
          warnings.push(
            `Context slug mismatch: payload targets "${parsedContextSlug}", current context is "${currentContext.slug}".`,
          );
        }

        const items: DraftUpdateItem[] = [];
        rawUpdates.forEach((entry, index) => {
          if (!entry || typeof entry !== 'object') return;
          const obj = entry as Record<string, unknown>;
          const text = typeof obj.text === 'string' ? obj.text.trim() : '';
          if (!text) return;

          const state = normalizeState(obj.state);
          const reason =
            typeof obj.reason === 'string' && obj.reason.trim() ? obj.reason.trim() : undefined;
          const evidenceQuote =
            typeof obj.evidenceQuote === 'string' && obj.evidenceQuote.trim()
              ? obj.evidenceQuote.trim()
              : undefined;
          const supersedes =
            typeof obj.supersedes === 'string' && obj.supersedes.trim()
              ? obj.supersedes.trim().toUpperCase()
              : undefined;
          const decisionKey =
            typeof obj.decisionKey === 'string' && obj.decisionKey.trim()
              ? normalizeDecisionKey(obj.decisionKey)
              : undefined;
          const structuredValue =
            typeof obj.structuredValue === 'string' && obj.structuredValue.trim()
              ? obj.structuredValue.trim()
              : undefined;
          const required = obj.required === true;
          const sourceRef =
            typeof obj.sourceRef === 'string' && obj.sourceRef.trim()
              ? obj.sourceRef.trim()
              : undefined;

          items.push({
            tempId: `draft_${index + 1}`,
            selected: true,
            state,
            text,
            origin: 'ai_proposal_approved',
            excerptVerified: false,
            ...(baseRevision !== undefined ? { basedOnRevision: baseRevision } : {}),
            ...(reason ? { reason } : {}),
            ...(evidenceQuote ? { evidenceQuote } : {}),
            ...(state === 'evidence' ? { delivery: normalizeDelivery(obj.delivery) } : {}),
            ...(supersedes ? { supersedes } : {}),
            ...(decisionKey ? { decisionKey } : {}),
            ...(structuredValue ? { structuredValue } : {}),
            ...(required ? { required: true } : {}),
            ...(sourceRef ? { sourceRef } : {}),
          });
        });

        return {
          items,
          parsedContextSlug,
          baseRevision,
          revisionMismatch,
          slugMismatch,
          usedFallback: false,
          warnings,
        };
      }
    } catch {
      // Fall through to forgiving line parser
    }
  }

  const fallbackItems = fallbackParseLines(unfenced);
  warnings.push(
    'Could not parse valid JSON updates — converted lines into editable draft items.',
  );

  return {
    items: fallbackItems,
    revisionMismatch: false,
    slugMismatch: false,
    usedFallback: true,
    warnings,
  };
}

export function classifyDiffItems(
  items: DraftUpdateItem[],
  activeEntries: LedgerEntry[],
  overlapThreshold = 0.55,
  currentRevision?: number,
): ClassifiedDiffItem[] {
  const activeById = new Map<string, LedgerEntry>();
  const activeByKey = new Map<string, LedgerEntry[]>();
  const exactIndex = new Map<string, LedgerEntry>();
  const activeConfirmed: Array<{ entry: LedgerEntry; tokens: Set<string> }> = [];

  for (const entry of activeEntries) {
    activeById.set(entry.id.toUpperCase(), entry);
    exactIndex.set(`${entry.state}|${normalizeExactText(entry.text)}`, entry);
    if (entry.decisionKey) {
      const k = normalizeDecisionKey(entry.decisionKey);
      const list = activeByKey.get(k) ?? [];
      list.push(entry);
      activeByKey.set(k, list);
    }
    if (entry.state === 'confirmed') {
      activeConfirmed.push({ entry, tokens: normalizeTokens(entry.text) });
    }
  }

  return items.map((item) => {
    const conflictReasons: string[] = [];
    const normalizedText = normalizeExactText(item.text);

    const dupMatch = exactIndex.get(`${item.state}|${normalizedText}`);
    if (dupMatch && !item.supersedes) {
      return {
        item: { ...item, selected: false },
        bucket: 'duplicate',
        duplicateEntry: dupMatch,
        conflictReasons: [],
      };
    }

    if (
      currentRevision !== undefined &&
      item.basedOnRevision !== undefined &&
      item.basedOnRevision < currentRevision
    ) {
      conflictReasons.push(
        `Prepared against REV ${item.basedOnRevision}, but context is now at REV ${currentRevision}.`,
      );
    }

    if (item.state === 'rejected' && !item.reason?.trim()) {
      conflictReasons.push('Rejected item is missing a mandatory reason.');
    }

    const supersedesId = item.supersedes?.trim().toUpperCase();
    const supersededEntry = supersedesId ? activeById.get(supersedesId) : undefined;
    if (supersedesId && !supersededEntry) {
      conflictReasons.push(
        `Supersedes target [${supersedesId}] is not an active entry in this context (missing, superseded, or withdrawn).`,
      );
    }

    let conflictEntry: LedgerEntry | undefined;
    let similarityScore: number | undefined;

    if (!supersededEntry && item.decisionKey) {
      const key = normalizeDecisionKey(item.decisionKey);
      const keyMatches = activeByKey.get(key) ?? [];
      if (keyMatches.length > 0) {
        const match = keyMatches[0];
        conflictEntry = match;
        if (
          item.structuredValue &&
          match.structuredValue &&
          areStructuredValuesConflicting(item.structuredValue, match.structuredValue)
        ) {
          conflictReasons.push(
            `Key "${key}" structured value differs from active [${match.id}]: "${match.structuredValue}" vs "${item.structuredValue}".`,
          );
        } else {
          conflictReasons.push(
            `Shares decision key "${key}" with active [${match.id}] without a supersedes link.`,
          );
        }
      }
    }

    if (!supersededEntry && !conflictEntry) {
      const incomingTokens = normalizeTokens(item.text);
      let bestScore = 0;
      let bestMatch: LedgerEntry | undefined;

      for (const candidate of activeConfirmed) {
        const score = jaccardSimilarity(incomingTokens, candidate.tokens);
        if (score >= overlapThreshold && score > bestScore) {
          bestScore = score;
          bestMatch = candidate.entry;
        }
      }

      if (bestMatch) {
        conflictEntry = bestMatch;
        similarityScore = bestScore;
        const marker = detectContradictionMarker(bestMatch.text, item.text);
        if (marker) {
          conflictReasons.push(
            `Potential contradiction (${marker}) with active confirmed [${bestMatch.id}] (${Math.round(bestScore * 100)}% overlap).`,
          );
        } else {
          conflictReasons.push(
            `High overlap (${Math.round(bestScore * 100)}%) with active confirmed [${bestMatch.id}] without a supersedes link.`,
          );
        }
      }
    }

    if (conflictReasons.length > 0) {
      return {
        item,
        bucket: 'conflict',
        supersededEntry,
        conflictEntry,
        similarityScore,
        conflictReasons,
      };
    }

    if (supersededEntry) {
      return {
        item,
        bucket: 'supersede',
        supersededEntry,
        conflictReasons: [],
      };
    }

    return {
      item,
      bucket: 'add',
      conflictReasons: [],
    };
  });
}
