import type { EvidenceDelivery, Id, Visibility } from "./types.js";

export type DisclosureScope = "personal" | "human_share" | "ai" | "device_transfer";

export interface DisclosurePolicy {
  scope: DisclosureScope;
  allowPrivate: boolean;
  allowSummaryOnly: boolean;
  allowEvidence: boolean;
  /** Optional override for specific scopes (e.g. allow evidence for human share but not AI). */
  allowFileAttachments: boolean;
}

export interface DisclosableItem {
  id: Id;
  visibility: Visibility;
  required?: boolean;
  delivery?: EvidenceDelivery;
}

export interface DisclosureEvaluation<T extends DisclosableItem> {
  scope: DisclosureScope;
  included: T[];
  excludedIds: Id[];
  /** Private entries blocked by policy (IDs only — never their contents!). */
  excludedPrivateEntryIds: Id[];
  /** True when a `required` entry was blocked by disclosure policy. */
  blockedRequiredWarning?: string;
  blockedRequiredIds: Id[];
  deliveryStates: Record<Id, EvidenceDelivery>;
}

export const DEFAULT_DISCLOSURE_POLICIES: Record<DisclosureScope, DisclosurePolicy> = {
  personal: {
    scope: "personal",
    allowPrivate: true,
    allowSummaryOnly: true,
    allowEvidence: true,
    allowFileAttachments: true,
  },
  device_transfer: {
    scope: "device_transfer",
    allowPrivate: true,
    allowSummaryOnly: true,
    allowEvidence: true,
    allowFileAttachments: true,
  },
  human_share: {
    scope: "human_share",
    allowPrivate: false,
    allowSummaryOnly: true,
    allowEvidence: true,
    allowFileAttachments: true,
  },
  ai: {
    scope: "ai",
    allowPrivate: false,
    allowSummaryOnly: true,
    allowEvidence: true,
    allowFileAttachments: false,
  },
};

/**
 * Evaluates whether a single item may be disclosed under the given scope policy.
 */
export function isVisibleInScope(
  visibility: Visibility,
  policy: DisclosurePolicy,
): boolean {
  if (visibility === "private") return policy.allowPrivate;
  if (visibility === "summary_allowed") return policy.allowSummaryOnly;
  if (visibility === "evidence_allowed") return policy.allowEvidence || policy.allowSummaryOnly;
  return false;
}

/**
 * Evaluates a collection of items against an independent disclosure scope
 * (`personal | human_share | ai | device_transfer`).
 *
 * CRITICAL PRIVACY INVARIANT:
 * If a `required` entry is blocked by disclosure policy, its ID is flagged
 * locally in `blockedRequiredIds` and `excludedPrivateEntryIds`, and its
 * private text/contents are NEVER leaked into the recipient payload.
 */
export function evaluateDisclosure<T extends DisclosableItem>(
  items: T[],
  scope: DisclosureScope,
  overridePolicy?: Partial<DisclosurePolicy>,
): DisclosureEvaluation<T> {
  const policy: DisclosurePolicy = {
    ...DEFAULT_DISCLOSURE_POLICIES[scope],
    ...overridePolicy,
    scope,
  };

  const included: T[] = [];
  const excludedIds: Id[] = [];
  const excludedPrivateEntryIds: Id[] = [];
  const blockedRequiredIds: Id[] = [];
  const deliveryStates: Record<Id, EvidenceDelivery> = {};

  for (const item of items) {
    if (!isVisibleInScope(item.visibility, policy)) {
      excludedIds.push(item.id);
      if (item.visibility === "private") {
        excludedPrivateEntryIds.push(item.id);
      }
      if (item.required) {
        blockedRequiredIds.push(item.id);
      }
      continue;
    }

    included.push(item);

    // Determine truthful evidence delivery state
    const requestedDelivery = item.delivery ?? "reference_only";
    if (requestedDelivery === "file_attached" && !policy.allowFileAttachments) {
      deliveryStates[item.id] = "reference_only";
    } else if (item.visibility === "summary_allowed" && requestedDelivery === "file_attached") {
      deliveryStates[item.id] = "excerpt_included";
    } else {
      deliveryStates[item.id] = requestedDelivery;
    }
  }

  const blockedRequiredWarning =
    blockedRequiredIds.length > 0
      ? `${blockedRequiredIds.length} required item(s) were withheld from this ${scope.replace(/_/g, " ")} export by privacy policy. Contents were not shared.`
      : undefined;

  return {
    scope,
    included,
    excludedIds,
    excludedPrivateEntryIds,
    blockedRequiredWarning,
    blockedRequiredIds,
    deliveryStates,
  };
}
