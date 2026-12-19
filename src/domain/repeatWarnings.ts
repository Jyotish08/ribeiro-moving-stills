import { getAllEarlierMoments } from "./lineage.js";
import type { Id, LedgerEntry, Moment, WorkspaceState } from "./types.js";

export type RepeatWarningTrigger =
  | "explicit_lineage"
  | "shared_decision_key"
  | "exact_phrase"
  | "text_range"
  | "linked_rejected_choice"
  | "prior_preparation_rule";

export interface RepeatWarning {
  id: string;
  trigger: RepeatWarningTrigger;
  headline: string;
  detail: string;
  sourceDecisionId?: Id;
  sourceDecisionCode?: string;
  sourceMomentId?: Id;
  passage?: string;
  dismissed?: boolean;
}

export interface RepeatWarningQuery {
  moment?: Moment;
  draftText?: string;
  decisionKey?: string;
  preparationId?: Id;
  dismissedIds?: Set<string>;
}

/**
 * Context-scoped "You changed this before" warning engine.
 * Triggered ONLY by explicit lineage, shared decisionKey, exact phrases,
 * text ranges, linked rejected choices, or prior preparation rules.
 * Never performs noisy global vocabulary matching.
 */
export function findRepeatWarnings(
  state: WorkspaceState,
  query: RepeatWarningQuery,
): RepeatWarning[] {
  const warnings: RepeatWarning[] = [];
  const seen = new Set<string>();
  const dismissed = query.dismissedIds ?? new Set<string>();

  const pushWarning = (w: RepeatWarning) => {
    if (seen.has(w.id) || dismissed.has(w.id)) return;
    seen.add(w.id);
    warnings.push(w);
  };

  const activeAndRejected = state.decisions.filter((d) => !d.withdrawn);
  const rejectedEntries = activeAndRejected.filter((d) => d.state === "rejected");

  // 1. Explicit lineage + linked rejected choices
  if (query.moment) {
    const ancestors = getAllEarlierMoments(state.moments, query.moment.id);
    const ancestorIds = new Set(ancestors.map((a) => a.id));
    const relatedIds = new Set([query.moment.id, ...ancestorIds]);

    for (const d of rejectedEntries) {
      const linkedToCurrent = d.relatedMomentIds.includes(query.moment.id);
      const linkedToAncestor = d.relatedMomentIds.some((id) => ancestorIds.has(id));
      if (linkedToCurrent) {
        pushWarning({
          id: `rw-rej-${d.id}-${query.moment.id}`,
          trigger: "linked_rejected_choice",
          headline: "You rejected a choice on this item before",
          detail: `${d.code}: ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`,
          sourceDecisionId: d.id,
          sourceDecisionCode: d.code,
          sourceMomentId: query.moment.id,
          passage: d.evidenceQuote,
        });
      } else if (linkedToAncestor) {
        const parentId = d.relatedMomentIds.find((id) => relatedIds.has(id));
        pushWarning({
          id: `rw-lin-${d.id}-${query.moment.id}`,
          trigger: "explicit_lineage",
          headline: "Earlier version had a rejected decision",
          detail: `${d.code}: ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`,
          sourceDecisionId: d.id,
          sourceDecisionCode: d.code,
          sourceMomentId: parentId,
          passage: d.evidenceQuote,
        });
      }
    }

    // 2. Text range overlaps against saved selections bound to this moment or its ancestors
    for (const sel of state.selections) {
      if (sel.anchor.kind !== "text_range" || !sel.excerpt) continue;
      if (!relatedIds.has(sel.momentId)) continue;
      const body = query.moment.body ?? "";
      if (sel.excerpt.length >= 12 && body.includes(sel.excerpt)) {
        const linkedRejection = rejectedEntries.find((d) =>
          d.relatedSelectionIds.includes(sel.id),
        );
        if (linkedRejection) {
          pushWarning({
            id: `rw-txt-${sel.id}-${linkedRejection.id}`,
            trigger: "text_range",
            headline: "This passage was flagged previously",
            detail: `${linkedRejection.code}: ${linkedRejection.text}${linkedRejection.reason ? ` — Reason: ${linkedRejection.reason}` : ""}`,
            sourceDecisionId: linkedRejection.id,
            sourceDecisionCode: linkedRejection.code,
            sourceMomentId: sel.momentId,
            passage: sel.excerpt,
          });
        }
      }
    }
  }

  // 3. Shared decisionKey against rejected or superseded decisions
  if (query.decisionKey?.trim()) {
    const key = query.decisionKey.trim().toLowerCase();
    for (const d of activeAndRejected) {
      if (d.decisionKey?.toLowerCase() !== key) continue;
      if (d.state === "rejected" || d.supersedes) {
        pushWarning({
          id: `rw-key-${d.id}`,
          trigger: "shared_decision_key",
          headline: `You changed "${d.decisionKey}" before`,
          detail: `${d.code} (${d.state}): ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`,
          sourceDecisionId: d.id,
          sourceDecisionCode: d.code,
          passage: d.evidenceQuote,
        });
      }
    }
  }

  // 4. Exact phrase match against rejected decisions' evidenceQuote / sourcePhrase
  const haystack = (query.draftText ?? query.moment?.body ?? "").toLowerCase();
  if (haystack.length >= 8) {
    for (const d of rejectedEntries) {
      const phrase = d.evidenceQuote?.trim();
      if (phrase && phrase.length >= 8 && haystack.includes(phrase.toLowerCase())) {
        pushWarning({
          id: `rw-phrase-${d.id}`,
          trigger: "exact_phrase",
          headline: "Exact phrase appeared in a previous rejection",
          detail: `${d.code}: ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`,
          sourceDecisionId: d.id,
          sourceDecisionCode: d.code,
          passage: phrase,
        });
      }
    }
  }

  // 5. Prior preparation rule sourcePhrase check
  if (query.preparationId && haystack.length > 0) {
    const prep = state.preparations.find((p) => p.id === query.preparationId);
    if (prep) {
      for (const req of prep.requirements) {
        if (req.sourcePhrase && req.sourcePhrase.length >= 8) {
          if (haystack.includes(req.sourcePhrase.toLowerCase())) {
            pushWarning({
              id: `rw-prep-${prep.id}-${req.id}`,
              trigger: "prior_preparation_rule",
              headline: `Matches saved setup rule: "${req.label}"`,
              detail: req.notes || req.sourcePhrase,
              passage: req.sourcePhrase,
            });
          }
        }
      }
    }
  }

  return warnings;
}

/**
 * Convenience helper returning previous decisions directly linked to a Moment
 * (for display inside PreviousFeedback without noise).
 */
export function getDecisionHistoryForMoment(
  state: WorkspaceState,
  momentId: Id,
): LedgerEntry[] {
  const ancestors = new Set(getAllEarlierMoments(state.moments, momentId).map((m) => m.id));
  ancestors.add(momentId);
  return state.decisions
    .filter((d) => d.relatedMomentIds.some((id) => ancestors.has(id)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
