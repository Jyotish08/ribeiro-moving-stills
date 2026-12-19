import { slugifyName, type Context, type LedgerEntry, type Visibility, type WorkspaceEvent } from "../../domain/types";

export interface SandboxV1Context {
  id: string;
  name: string;
  slug: string;
  revision: number;
  objective?: string;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}

export interface SandboxV1Entry {
  id: string;
  contextId: string;
  state: "confirmed" | "rejected" | "exploring" | "evidence";
  text: string;
  reason?: string;
  evidenceQuote?: string;
  delivery?: "excerpt_included" | "file_attached" | "reference_only";
  supersedes?: string;
  cold?: boolean;
  required?: boolean;
  decisionKey?: string;
  structuredValue?: string;
  origin?: "user" | "ai_proposal_approved" | "imported";
  sourceRef?: string;
  approvedAt?: string;
  excerptVerified?: boolean;
  disclosure?: "private" | "bundle_eligible" | "evidence_on_request";
  withdrawn?: boolean;
  withdrawnAt?: string;
  createdAt: string;
  revision: number;
  [key: string]: unknown;
}

const KNOWN_CONTEXT_KEYS = new Set([
  "id",
  "name",
  "slug",
  "revision",
  "objective",
  "createdAt",
  "updatedAt",
]);

const KNOWN_ENTRY_KEYS = new Set([
  "id",
  "contextId",
  "state",
  "text",
  "reason",
  "evidenceQuote",
  "delivery",
  "supersedes",
  "cold",
  "required",
  "decisionKey",
  "structuredValue",
  "origin",
  "sourceRef",
  "approvedAt",
  "excerptVerified",
  "disclosure",
  "withdrawn",
  "withdrawnAt",
  "createdAt",
  "revision",
]);

function extractExtensions(
  obj: Record<string, unknown>,
  knownKeys: Set<string>,
): Record<string, unknown> | undefined {
  const ext: Record<string, unknown> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(obj)) {
    if (!knownKeys.has(k)) {
      ext[k] = v;
      hasAny = true;
    }
  }
  return hasAny ? ext : undefined;
}

function mapDisclosure(disclosure?: SandboxV1Entry["disclosure"]): Visibility {
  if (disclosure === "private") return "private";
  if (disclosure === "evidence_on_request") return "evidence_allowed";
  return "summary_allowed";
}

/**
 * Pure, idempotent v1 Sandbox -> v2 WorkspaceEvent[] migration.
 * Preserves IDs, values, and unknown fields under `extensions`.
 * When `existingDecisionIds` is supplied, repeated imports skip already-migrated entries.
 */
export function migrateSandboxV1ToEvents(
  v1Context: SandboxV1Context,
  v1Entries: SandboxV1Entry[],
  options?: {
    existingContext?: boolean;
    existingDecisionIds?: Set<string>;
  },
): WorkspaceEvent[] {
  const events: WorkspaceEvent[] = [];
  const contextExt = extractExtensions(v1Context, KNOWN_CONTEXT_KEYS);

  if (!options?.existingContext) {
    const context: Context = {
      id: v1Context.id,
      schemaVersion: 2,
      name: v1Context.name,
      slug: slugifyName(v1Context.slug || v1Context.name),
      revision: 0,
      ...(v1Context.objective ? { objective: v1Context.objective } : {}),
      createdAt: v1Context.createdAt,
      updatedAt: v1Context.updatedAt,
      ...(contextExt ? { extensions: contextExt } : {}),
    };
    events.push({ type: "context.created", context });
  }

  const seenIds = options?.existingDecisionIds ?? new Set<string>();

  for (const old of v1Entries) {
    const stableId = `mig-${v1Context.id}-${old.id}`;
    if (seenIds.has(stableId) || seenIds.has(old.id)) {
      continue;
    }

    const entryExt = extractExtensions(old, KNOWN_ENTRY_KEYS);
    const entry: LedgerEntry = {
      id: stableId,
      contextId: v1Context.id,
      code: old.id,
      state: old.state,
      text: old.text,
      ...(old.reason ? { reason: old.reason } : {}),
      ...(old.evidenceQuote ? { evidenceQuote: old.evidenceQuote } : {}),
      ...(old.delivery ? { delivery: old.delivery } : {}),
      ...(old.supersedes ? { supersedes: old.supersedes.toUpperCase() } : {}),
      ...(old.cold !== undefined ? { cold: old.cold } : {}),
      ...(old.required ? { required: true } : {}),
      ...(old.decisionKey ? { decisionKey: old.decisionKey } : {}),
      ...(old.structuredValue ? { structuredValue: old.structuredValue } : {}),
      relatedMomentIds: [],
      relatedSelectionIds: [],
      visibility: mapDisclosure(old.disclosure),
      source: {
        kind: "migration",
        ref: old.sourceRef ?? "sandbox-v1",
        approvedAt: old.approvedAt ?? old.createdAt,
        ...(old.excerptVerified !== undefined ? { excerptVerified: old.excerptVerified } : {}),
      },
      ...(old.withdrawn ? { withdrawn: true } : {}),
      ...(old.withdrawnAt ? { withdrawnAt: old.withdrawnAt } : {}),
      createdAt: old.createdAt,
      updatedAt: old.createdAt,
      revision: old.revision,
      ...(entryExt ? { extensions: entryExt } : {}),
    };

    events.push({ type: "decision.added", entry });
  }

  return events;
}
