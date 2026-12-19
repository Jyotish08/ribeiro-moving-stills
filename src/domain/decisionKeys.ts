import { getSupersededCodes, normalizeDecisionKey } from "./decisions.js";
import type { Id, LedgerEntry } from "./types.js";

export type StructuredValueType = "string" | "number" | "date" | "boolean";

export interface ParsedStructuredValue {
  type: StructuredValueType;
  value: string | number | boolean;
  unit?: string;
  normalized: string;
}

export interface DecisionKeyConflict {
  decisionKey: string;
  entryIds: Id[];
  codes: string[];
  values: string[];
  reason: string;
}

/**
 * Parses a raw `structuredValue` string into a typed representation supporting
 * `string | number | date | boolean` with an optional unit (e.g. "500-usd", "1500 words", "true", "2026-05-01").
 */
export function parseStructuredValue(
  raw: string | number | boolean | undefined,
  explicitUnit?: string,
): ParsedStructuredValue | null {
  if (raw === undefined || raw === null) return null;

  if (typeof raw === "boolean") {
    return {
      type: "boolean",
      value: raw,
      normalized: raw ? "true" : "false",
    };
  }

  if (typeof raw === "number" && Number.isFinite(raw)) {
    const unit = explicitUnit?.trim().toLowerCase() || undefined;
    return {
      type: "number",
      value: raw,
      unit,
      normalized: unit ? `${raw}:${unit}` : `${raw}`,
    };
  }

  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  if (lower === "true" || lower === "yes") {
    return { type: "boolean", value: true, normalized: "true" };
  }
  if (lower === "false" || lower === "no") {
    return { type: "boolean", value: false, normalized: "false" };
  }

  // ISO date YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      const dateOnly = trimmed.slice(0, 10);
      return { type: "date", value: dateOnly, normalized: `date:${dateOnly}` };
    }
  }

  // Number with optional unit (e.g. "500-usd", "1500 words", "42px")
  const numUnitMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)(?:[\s_-]*([a-zA-Z%$€£]+))?$/);
  if (numUnitMatch) {
    const num = Number(numUnitMatch[1]);
    const unit = (explicitUnit ?? numUnitMatch[2])?.trim().toLowerCase() || undefined;
    if (Number.isFinite(num)) {
      return {
        type: "number",
        value: num,
        unit,
        normalized: unit ? `${num}:${unit}` : `${num}`,
      };
    }
  }

  return {
    type: "string",
    value: trimmed,
    unit: explicitUnit?.trim().toLowerCase() || undefined,
    normalized: lower.replace(/\s+/g, " "),
  };
}

/**
 * Compares two structured values deterministically.
 * Returns true when they represent conflicting values.
 */
export function areStructuredValuesConflicting(
  a: string | number | boolean | undefined,
  b: string | number | boolean | undefined,
  unitA?: string,
  unitB?: string,
): boolean {
  const pa = parseStructuredValue(a, unitA);
  const pb = parseStructuredValue(b, unitB);
  if (!pa || !pb) return false;
  return pa.normalized !== pb.normalized;
}

/**
 * Detects active (non-withdrawn, non-superseded) LedgerEntry conflicts that share
 * the same canonical `decisionKey` with incompatible `structuredValue`s or states.
 */
export function detectDecisionKeyConflicts(entries: LedgerEntry[]): DecisionKeyConflict[] {
  const superseded = getSupersededCodes(entries);
  const activeWithKey = new Map<string, LedgerEntry[]>();

  for (const entry of entries) {
    if (entry.withdrawn) continue;
    if (superseded.has(entry.code.toUpperCase())) continue;
    if (!entry.decisionKey?.trim()) continue;
    const key = normalizeDecisionKey(entry.decisionKey);
    const list = activeWithKey.get(key) ?? [];
    list.push(entry);
    activeWithKey.set(key, list);
  }

  const conflicts: DecisionKeyConflict[] = [];
  for (const [decisionKey, list] of activeWithKey.entries()) {
    if (list.length < 2) continue;

    const normalizedValues = new Set<string>();
    const states = new Set<string>();
    for (const e of list) {
      states.add(e.state);
      const parsed = parseStructuredValue(e.structuredValue);
      if (parsed) normalizedValues.add(parsed.normalized);
    }

    if (normalizedValues.size > 1) {
      conflicts.push({
        decisionKey,
        entryIds: list.map((e) => e.id),
        codes: list.map((e) => e.code),
        values: list.map((e) => e.structuredValue ?? e.text),
        reason: `Active entries share key "${decisionKey}" with conflicting structured values.`,
      });
    } else if (states.has("confirmed") && states.has("rejected")) {
      conflicts.push({
        decisionKey,
        entryIds: list.map((e) => e.id),
        codes: list.map((e) => e.code),
        values: list.map((e) => `${e.state}: ${e.text}`),
        reason: `Active entries share key "${decisionKey}" with both confirmed and rejected states.`,
      });
    }
  }

  return conflicts;
}
