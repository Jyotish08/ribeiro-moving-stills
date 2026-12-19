import type {
  Asset,
  AssetHash,
  Context,
  Id,
  PendingProposal,
  WorkspaceCommit,
  WorkspaceEvent,
  WorkspaceState,
} from "../domain/types.js";

export interface CommitCommand {
  contextId: Id;
  expectedRevision: number;
  author: string;
  summary: string;
  events: WorkspaceEvent[];
}

export interface StoredAssetResult {
  asset: Asset;
  bytes: Uint8Array;
}

/**
 * Shared async storage contract for both Standalone Browser Mode (IndexedDbRepository)
 * and Connected Local Disk Mode (FileRepository / ConnectedRepository).
 */
export interface MemoryRepository {
  listContexts(): Promise<Context[]>;
  getContext(idOrSlug: Id): Promise<Context | null>;
  getRevision(idOrSlug: Id): Promise<number | null>;
  getState(idOrSlug: Id): Promise<WorkspaceState | null>;
  getCommits(idOrSlug: Id): Promise<WorkspaceCommit[]>;
  commit(command: CommitCommand): Promise<{ commit: WorkspaceCommit; state: WorkspaceState }>;
  listPending(idOrSlug: Id): Promise<PendingProposal[]>;
  stageProposal(
    idOrSlug: Id,
    proposal: Omit<PendingProposal, "id" | "contextId" | "stagedAt">,
  ): Promise<PendingProposal>;
  dismissProposal(idOrSlug: Id, proposalId: Id): Promise<boolean>;
  putAsset(
    bytes: Uint8Array,
    meta: Omit<Asset, "hash" | "sizeBytes" | "createdAt">,
  ): Promise<Asset>;
  getAsset(hash: AssetHash): Promise<StoredAssetResult | null>;
}
