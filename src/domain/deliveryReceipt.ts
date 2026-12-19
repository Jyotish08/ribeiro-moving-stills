import {
  createDomainId,
  type EvidenceDelivery,
  type Id,
  type ISODate,
} from "./types.js";

export type RecipientKind = "ai_copy" | "ai_mcp" | "human_share" | "portable_export";

export interface DeliveryReceiptV3 {
  id: Id;
  contextId: Id;
  contextSlug: string;
  snapshotId?: Id;
  recipientKind: RecipientKind;
  recipientLabel?: string;
  revision: number;
  sinceRevision?: number;
  isDelta: boolean;
  includedEntryIds: Id[];
  omittedEntryIds: Id[];
  excludedPrivateEntryIds: Id[];
  evidenceDeliveryStates: Record<Id, EvidenceDelivery>;
  timestamp: ISODate;
  /** Receipts are immutable once created. */
  immutable: true;
}

export interface CreateDeliveryReceiptInput {
  contextId: Id;
  contextSlug: string;
  snapshotId?: Id;
  recipientKind: RecipientKind;
  recipientLabel?: string;
  revision: number;
  sinceRevision?: number;
  isDelta?: boolean;
  includedEntryIds: Id[];
  omittedEntryIds?: Id[];
  excludedPrivateEntryIds?: Id[];
  evidenceDeliveryStates?: Record<Id, EvidenceDelivery>;
  timestamp?: ISODate;
}

/**
 * Creates an immutable delivery receipt capturing exactly what left ARA
 * and under what evidence delivery state (`excerpt_included | file_attached | reference_only`).
 */
export function createDeliveryReceipt(
  input: CreateDeliveryReceiptInput,
): DeliveryReceiptV3 {
  const receipt: DeliveryReceiptV3 = {
    id: createDomainId("rcpt"),
    contextId: input.contextId,
    contextSlug: input.contextSlug,
    snapshotId: input.snapshotId,
    recipientKind: input.recipientKind,
    recipientLabel: input.recipientLabel,
    revision: input.revision,
    sinceRevision: input.sinceRevision,
    isDelta: input.isDelta ?? false,
    includedEntryIds: Object.freeze([...input.includedEntryIds]) as Id[],
    omittedEntryIds: Object.freeze([...(input.omittedEntryIds ?? [])]) as Id[],
    excludedPrivateEntryIds: Object.freeze([
      ...(input.excludedPrivateEntryIds ?? []),
    ]) as Id[],
    evidenceDeliveryStates: Object.freeze({
      ...(input.evidenceDeliveryStates ?? {}),
    }) as Record<Id, EvidenceDelivery>,
    timestamp: input.timestamp ?? new Date().toISOString(),
    immutable: true,
  };
  return Object.freeze(receipt);
}
