export type Id = string;
export type ISODate = string;
export type AssetHash = string;

export type WorkspaceMode = "browser" | "connected";

export type Visibility = "private" | "summary_allowed" | "evidence_allowed";

export type EvidenceDelivery = "excerpt_included" | "file_attached" | "reference_only";

export type LedgerState = "confirmed" | "rejected" | "exploring" | "evidence";

export type MomentKind = "file" | "image" | "audio" | "video" | "note" | "mixed";

export type ContextTiming = "at_capture" | "added_later" | "imported";

export interface RevisionRef {
  contextId: Id;
  revision: number;
  commitId?: Id;
}

export interface EntityBase {
  id: Id;
  createdAt: ISODate;
  updatedAt: ISODate;
  extensions?: Record<string, unknown>;
}

/** UI label: Space */
export interface Context extends EntityBase {
  schemaVersion: 2;
  slug: string;
  name: string;
  objective?: string;
  revision: number;
  temporary?: boolean;
  visibility?: Visibility;
}

export interface Asset {
  hash: AssetHash;
  mimeType: string;
  sizeBytes: number;
  originalFilename?: string;
  /** True when the stored bytes are the unmodified original upload. */
  isOriginal: boolean;
  /** Optional downscaled preview hash stored separately from original bytes. */
  previewHash?: AssetHash;
  transcript?: string;
  createdAt: ISODate;
  extensions?: Record<string, unknown>;
}

export interface SelectionAnchor {
  kind:
    | "text_range"
    | "time_range"
    | "audio_range"
    | "video_range"
    | "image_region"
    | "pdf_page"
    | "whole_asset";
  startOffset?: number;
  endOffset?: number;
  startSec?: number;
  endSec?: number;
  startMs?: number;
  endMs?: number;
  page?: number;
  xPct?: number;
  yPct?: number;
  wPct?: number;
  hPct?: number;
}

export interface MaterialSelection extends EntityBase {
  contextId: Id;
  momentId: Id;
  assetHash?: AssetHash;
  /** Optional revision/document binding so text ranges never silently drift onto edited docs. */
  sourceRevision?: number;
  anchor: SelectionAnchor;
  excerpt?: string;
  label?: string;
  visibility: Visibility;
}

export interface OriginalContext {
  timing: ContextTiming;
  note?: string;
  voiceAssetHash?: AssetHash;
  recordedAt?: ISODate;
  recordedOn?: string;
  sealedUntil?: ISODate;
  missingReason?: string;
}

export interface HistoricalUpdate {
  id: Id;
  kind: "revisit_memo" | "retrospective_note" | "status_change";
  createdAt: ISODate;
  text?: string;
  label?: string;
  audioAssetHash?: AssetHash;
  durationSec?: number;
  waveformPeaks?: number[];
}

export interface Moment extends EntityBase {
  contextId: Id;
  kind: MomentKind;
  title?: string;
  body?: string;
  assetHash?: AssetHash;
  previewHash?: AssetHash;
  originalFilename?: string;
  mimeType?: string;
  sizeBytes?: number;
  parentMomentIds: Id[];
  originalContext: OriginalContext;
  versionFamilyId?: Id;
  updates?: HistoricalUpdate[];
  visibility: Visibility;
  tags?: string[];
  legacy?: Record<string, unknown>;
}

export interface VersionFamily extends EntityBase {
  contextId: Id;
  label: string;
  memberMomentIds: Id[];
  /** Explicit human-approved current version — NOT automatically the newest draft. */
  currentMomentId?: Id;
}

export interface DecisionSource {
  kind: "user" | "ai_proposal_approved" | "imported" | "migration";
  ref?: string;
  actor?: string;
  approvedAt?: ISODate;
  excerptVerified?: boolean;
}

export interface LedgerEntry extends EntityBase {
  contextId: Id;
  /** Short readable ID inside the context (e.g. D01, R01, Q01, E01). */
  code: string;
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
  relatedMomentIds: Id[];
  relatedSelectionIds: Id[];
  visibility: Visibility;
  source: DecisionSource;
  withdrawn?: boolean;
  withdrawnAt?: ISODate;
  revision: number;
}

export type RequirementCheckMode = "presence" | "manual" | "count";

export interface Requirement {
  id: Id;
  label: string;
  minimumCount: number;
  linkedItemIds: Id[];
  checkMode: RequirementCheckMode;
  sourcePhrase?: string;
  notes?: string;
}

export type PreparationItemKind =
  | "fixed_moment"
  | "current_version"
  | "selection"
  | "decision";

export interface PreparationItemRef {
  id: Id;
  kind: PreparationItemKind;
  targetId: Id;
  versionFamilyId?: Id;
  label?: string;
  includeNote?: string;
}

export interface Preparation extends EntityBase {
  contextId: Id;
  name: string;
  objective?: string;
  instructionsText?: string;
  requirements: Requirement[];
  items: PreparationItemRef[];
  includeDecisions: boolean;
  excludePrivate: boolean;
  excludeSuperseded: boolean;
  excludeUnrelatedVersions: boolean;
  lastSnapshotId?: Id;
  legacyRoomId?: Id;
}

export interface HandoffSnapshotItem {
  refId: Id;
  kind: PreparationItemKind;
  resolvedId: Id;
  title?: string;
  summary: string;
  assetHash?: AssetHash;
  mimeType?: string;
  visibility: Visibility;
  delivery: EvidenceDelivery;
  status: "included" | "missing" | "replaced";
  warning?: string;
}

export interface HandoffSnapshot {
  id: Id;
  contextId: Id;
  preparationId?: Id;
  contextRevision: number;
  title: string;
  objective?: string;
  createdAt: ISODate;
  /** Immutable once finalized. */
  finalized: true;
  markdown: string;
  items: HandoffSnapshotItem[];
  excludedCount: number;
  missingRequirements: string[];
  extensions?: Record<string, unknown>;
}

export interface PendingProposal {
  id: Id;
  contextId: Id;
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
  relatedMomentIds?: Id[];
  relatedSelectionIds?: Id[];
  visibility?: Visibility;
  sourceRef?: string;
  sourceActor?: string;
  basedOnRevision?: number;
  stagedAt: ISODate;
  extensions?: Record<string, unknown>;
}

export type WorkspaceEvent =
  | { type: "context.created"; context: Context }
  | { type: "context.updated"; patch: Partial<Pick<Context, "name" | "objective" | "temporary" | "visibility">> }
  | { type: "moment.added"; moment: Moment }
  | { type: "moment.updated"; momentId: Id; patch: Partial<Moment> }
  | { type: "selection.added"; selection: MaterialSelection }
  | { type: "versionFamily.upserted"; family: VersionFamily }
  | { type: "versionFamily.setCurrent"; familyId: Id; momentId: Id }
  | { type: "decision.added"; entry: LedgerEntry }
  | { type: "decision.withdrawn"; entryIdOrCode: string; withdrawnAt: ISODate }
  | { type: "decision.reinstated"; entryIdOrCode: string }
  | { type: "preparation.upserted"; preparation: Preparation }
  | { type: "snapshot.finalized"; snapshot: HandoffSnapshot }
  | { type: "asset.registered"; asset: Asset };

export interface WorkspaceCommit {
  id: Id;
  contextId: Id;
  revision: number;
  parentRevision: number;
  createdAt: ISODate;
  author: string;
  summary: string;
  events: WorkspaceEvent[];
  extensions?: Record<string, unknown>;
}

export interface WorkspaceState {
  context: Context;
  assets: Record<AssetHash, Asset>;
  moments: Moment[];
  selections: MaterialSelection[];
  versionFamilies: VersionFamily[];
  decisions: LedgerEntry[];
  preparations: Preparation[];
  snapshots: HandoffSnapshot[];
}

export function slugifyName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "untitled-space";
}

export function createDomainId(prefix = "id"): Id {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
