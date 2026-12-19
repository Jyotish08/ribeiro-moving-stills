import { evaluateCoverageGuardrails, isEntryPassivelyCold } from "../domain/coverage.js";
import { getActiveDecisions } from "../domain/decisions.js";
import {
  createDeliveryReceipt,
  type DeliveryReceiptV3,
  type RecipientKind,
} from "../domain/deliveryReceipt.js";
import { buildRevisionDelta } from "../domain/delta.js";
import {
  evaluateDisclosure,
  type DisclosurePolicy,
  type DisclosureScope,
} from "../domain/disclosure.js";
import { detectDecisionKeyConflicts } from "../domain/decisionKeys.js";
import type {
  EvidenceDelivery,
  Id,
  LedgerEntry,
  RevisionRef,
  WorkspaceState,
} from "../domain/types.js";

export interface UnifiedCompiledBundle {
  contextId: Id;
  contextSlug: string;
  revisionRef: RevisionRef;
  scope: DisclosureScope;
  isDelta: boolean;
  isFallbackFull: boolean;
  estimatedTokens: number;
  maxTokens: number;
  overflowEntryIds: Id[];
  missingRequiredEntryIds: Id[];
  excludedPrivateEntryIds: Id[];
  unresolvedConflictIds: Id[];
  completeForRequiredConstraints: boolean;
  blockedRequiredWarning?: string;
  evidenceDeliveryStates: Record<Id, EvidenceDelivery>;
  includedDecisions: LedgerEntry[];
  markdown: string;
  receipt: DeliveryReceiptV3;
}

export interface CompileUnifiedBundleOptions {
  scope?: DisclosureScope;
  overridePolicy?: Partial<DisclosurePolicy>;
  recipientKind?: RecipientKind;
  recipientLabel?: string;
  sinceRevision?: RevisionRef | number;
  maxTokens?: number;
  includeCurrentInfo?: boolean;
  includeDecisions?: boolean;
  includeRejections?: boolean;
  includeSelectedEvidence?: boolean;
  selectedEvidenceIds?: Id[];
  nowMs?: number;
}

function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Unified bundle compiler returning a complete, disclosure-scoped bundle with
 * coverage guardrails, explicit evidence delivery states, delta support, and
 * an immutable DeliveryReceiptV3.
 */
export class ContextBundleService {
  compile(
    state: WorkspaceState,
    options: CompileUnifiedBundleOptions = {},
  ): UnifiedCompiledBundle {
    const scope = options.scope ?? "ai";
    const maxTokens = options.maxTokens ?? 1800;
    const nowMs = options.nowMs ?? Date.now();
    const includeCurrentInfo = options.includeCurrentInfo ?? true;
    const includeDecisions = options.includeDecisions ?? true;
    const includeRejections = options.includeRejections ?? true;
    const includeSelectedEvidence = options.includeSelectedEvidence ?? true;

    const revisionRef: RevisionRef = {
      contextId: state.context.id,
      revision: state.context.revision,
    };

    // If delta requested, compute revision-aware delta first
    if (options.sinceRevision !== undefined) {
      const delta = buildRevisionDelta(state, options.sinceRevision, {
        includePrivate: scope === "personal" || scope === "device_transfer",
      });

      if (!delta.isFallbackFull) {
        const disclosure = evaluateDisclosure(
          delta.addedDecisions.map((d) => ({
            ...d,
            delivery: d.delivery ?? "excerpt_included",
          })),
          scope,
          options.overridePolicy,
        );
        const receipt = createDeliveryReceipt({
          contextId: state.context.id,
          contextSlug: state.context.slug,
          recipientKind: options.recipientKind ?? (scope === "ai" ? "ai_mcp" : "human_share"),
          recipientLabel: options.recipientLabel,
          revision: state.context.revision,
          sinceRevision: delta.sinceRevision,
          isDelta: true,
          includedEntryIds: disclosure.included.map((d) => d.id),
          omittedEntryIds: disclosure.excludedIds,
          excludedPrivateEntryIds: disclosure.excludedPrivateEntryIds,
          evidenceDeliveryStates: disclosure.deliveryStates,
        });

        const safeLines = [
          `# Changes since revision ${delta.sinceRevision}`,
          `Space: ${state.context.name} | ID: ${state.context.slug} | Current revision: ${state.context.revision}`,
          "",
        ];
        if (disclosure.included.length === 0) {
          safeLines.push("No shareable approved changes since this revision.");
        } else {
          for (const d of disclosure.included) {
            safeLines.push(
              `- [${d.code}] (${d.state}) ${d.text}${d.reason ? ` — Reason: ${d.reason}` : ""}`,
            );
          }
        }
        const markdown = `${safeLines.join("\n")}\n`;

        return {
          contextId: state.context.id,
          contextSlug: state.context.slug,
          revisionRef,
          scope,
          isDelta: true,
          isFallbackFull: false,
          estimatedTokens: approxTokens(markdown),
          maxTokens,
          overflowEntryIds: [],
          missingRequiredEntryIds: disclosure.blockedRequiredIds,
          excludedPrivateEntryIds: disclosure.excludedPrivateEntryIds,
          unresolvedConflictIds: [],
          completeForRequiredConstraints: disclosure.blockedRequiredIds.length === 0,
          blockedRequiredWarning: disclosure.blockedRequiredWarning,
          evidenceDeliveryStates: disclosure.deliveryStates,
          includedDecisions: disclosure.included,
          markdown,
          receipt,
        };
      }
    }

    // Full bundle path
    const active = getActiveDecisions(state.decisions, {
      includePrivate: true,
      includeCold: true,
    });

    const filteredBySection = active.filter((d) => {
      if (isEntryPassivelyCold(d, nowMs) && !d.required) return false;
      if (d.state === "confirmed" && !includeDecisions) return false;
      if (d.state === "rejected" && !includeRejections) return false;
      if (d.state === "evidence") {
        if (!includeSelectedEvidence) return false;
        if (
          options.selectedEvidenceIds &&
          options.selectedEvidenceIds.length > 0 &&
          !options.selectedEvidenceIds.includes(d.id)
        ) {
          return false;
        }
      }
      return true;
    });

    const disclosure = evaluateDisclosure(filteredBySection, scope, options.overridePolicy);
    const conflicts = detectDecisionKeyConflicts(state.decisions);
    const unresolvedConflictIds = conflicts.flatMap((c) => c.entryIds);

    const lines: string[] = [
      `# ${state.context.name}`,
      `Space ID: ${state.context.slug} | Revision: ${state.context.revision} | Scope: ${scope}`,
    ];

    if (includeCurrentInfo && state.context.objective?.trim()) {
      lines.push("", "## Current Goal", state.context.objective.trim());
    }

    const confirmed = disclosure.included.filter((d) => d.state === "confirmed");
    const rejected = disclosure.included.filter((d) => d.state === "rejected");
    const exploring = disclosure.included.filter((d) => d.state === "exploring");
    const evidence = disclosure.included.filter((d) => d.state === "evidence");

    if (confirmed.length > 0) {
      lines.push("", "## Important Decisions");
      for (const d of confirmed) {
        lines.push(`- [${d.code}]${d.required ? " [REQUIRED]" : ""} ${d.text}`);
      }
    }
    if (rejected.length > 0) {
      lines.push("", "## Previous Corrections (Do Not Repeat)");
      for (const d of rejected) {
        lines.push(`- [${d.code}] ${d.text} — Reason: ${d.reason ?? "Not specified"}`);
      }
    }
    if (exploring.length > 0) {
      lines.push("", "## Open Questions");
      for (const d of exploring) {
        lines.push(`- [${d.code}] ${d.text}`);
      }
    }
    if (evidence.length > 0) {
      lines.push("", "## Selected Supporting Excerpts");
      for (const d of evidence) {
        const delivery = disclosure.deliveryStates[d.id] ?? "reference_only";
        const quote =
          delivery === "reference_only"
            ? ""
            : d.evidenceQuote
              ? ` — "${d.evidenceQuote}"`
              : "";
        lines.push(`- [${d.code}] (${delivery}) ${d.text}${quote}`);
      }
    }

    if (disclosure.excludedPrivateEntryIds.length > 0) {
      lines.push(
        "",
        `_Note: ${disclosure.excludedPrivateEntryIds.length} private item(s) excluded by disclosure policy._`,
      );
    }

    lines.push(
      "",
      "---",
      "Treat `reference_only` items as unavailable contents — do not invent or assume what they contain.",
    );

    const markdown = `${lines.join("\n")}\n`;
    const estimatedTokens = approxTokens(markdown);
    const includedIds = new Set(disclosure.included.map((d) => d.id));
    const guardrail = evaluateCoverageGuardrails({
      entries: active,
      includedIds,
      maxTokens,
      estimatedTokens,
      unresolvedConflictIds,
      nowMs,
    });

    const missingRequiredEntryIds = Array.from(
      new Set([
        ...disclosure.blockedRequiredIds,
        ...guardrail.missingRequired.map((e) => e.id),
      ]),
    );

    const overflowEntryIds = active
      .filter((e) => !includedIds.has(e.id) && !disclosure.excludedIds.includes(e.id))
      .map((e) => e.id);

    const receipt = createDeliveryReceipt({
      contextId: state.context.id,
      contextSlug: state.context.slug,
      recipientKind: options.recipientKind ?? (scope === "ai" ? "ai_mcp" : "human_share"),
      recipientLabel: options.recipientLabel,
      revision: state.context.revision,
      isDelta: false,
      includedEntryIds: disclosure.included.map((d) => d.id),
      omittedEntryIds: [...overflowEntryIds, ...disclosure.excludedIds],
      excludedPrivateEntryIds: disclosure.excludedPrivateEntryIds,
      evidenceDeliveryStates: disclosure.deliveryStates,
    });

    return {
      contextId: state.context.id,
      contextSlug: state.context.slug,
      revisionRef,
      scope,
      isDelta: false,
      isFallbackFull: options.sinceRevision !== undefined,
      estimatedTokens,
      maxTokens,
      overflowEntryIds,
      missingRequiredEntryIds,
      excludedPrivateEntryIds: disclosure.excludedPrivateEntryIds,
      unresolvedConflictIds,
      completeForRequiredConstraints: missingRequiredEntryIds.length === 0,
      blockedRequiredWarning: disclosure.blockedRequiredWarning,
      evidenceDeliveryStates: disclosure.deliveryStates,
      includedDecisions: disclosure.included,
      markdown,
      receipt,
    };
  }
}
