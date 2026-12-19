import { buildWorkspaceState } from "../domain/projections";
import { buildCommit } from "../domain/revisions";
import {
  createDomainId,
  type Asset,
  type AssetHash,
  type Context,
  type Id,
  type PendingProposal,
  type WorkspaceCommit,
  type WorkspaceState,
} from "../domain/types";
import { idbDelete, idbGet, idbGetMedia, idbPutMedia, idbSet, withStorageLock } from "../lib/db";
import { computeBlobSha256 } from "../lib/media";
import type { CommitCommand, MemoryRepository, StoredAssetResult } from "./MemoryRepository";

const V2_CONTEXT_IDS_KEY = "ara_v2_context_ids";
const V2_ASSETS_META_KEY = "ara_v2_assets_meta";
const commitsKey = (contextId: Id) => `ara_v2_commits_${contextId}`;
const pendingKey = (contextId: Id) => `ara_v2_pending_${contextId}`;

export class IndexedDbRepository implements MemoryRepository {
  private async readContextIds(): Promise<Id[]> {
    const raw = await idbGet<Id[]>(V2_CONTEXT_IDS_KEY);
    return Array.isArray(raw) ? raw : [];
  }

  private async readCommitsInternal(contextId: Id): Promise<WorkspaceCommit[]> {
    const raw = await idbGet<WorkspaceCommit[]>(commitsKey(contextId));
    return Array.isArray(raw) ? raw : [];
  }

  private async readAssetsMeta(): Promise<Record<AssetHash, Asset>> {
    const raw = await idbGet<Record<AssetHash, Asset>>(V2_ASSETS_META_KEY);
    return raw && typeof raw === "object" ? raw : {};
  }

  private async resolveContextId(idOrSlug: Id): Promise<Id | null> {
    const ids = await this.readContextIds();
    if (ids.includes(idOrSlug)) return idOrSlug;
    for (const id of ids) {
      const commits = await this.readCommitsInternal(id);
      const state = buildWorkspaceState(commits);
      if (state && (state.context.id === idOrSlug || state.context.slug === idOrSlug)) {
        return id;
      }
    }
    return null;
  }

  async listContexts(): Promise<Context[]> {
    const ids = await this.readContextIds();
    const contexts: Context[] = [];
    for (const id of ids) {
      const commits = await this.readCommitsInternal(id);
      const state = buildWorkspaceState(commits);
      if (state) contexts.push(state.context);
    }
    return contexts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getContext(idOrSlug: Id): Promise<Context | null> {
    const state = await this.getState(idOrSlug);
    return state?.context ?? null;
  }

  async getRevision(idOrSlug: Id): Promise<number | null> {
    const ctx = await this.getContext(idOrSlug);
    return ctx ? ctx.revision : null;
  }

  async getCommits(idOrSlug: Id): Promise<WorkspaceCommit[]> {
    const id = await this.resolveContextId(idOrSlug);
    if (!id) return [];
    const commits = await this.readCommitsInternal(id);
    return [...commits].sort((a, b) => a.revision - b.revision);
  }

  async getState(idOrSlug: Id): Promise<WorkspaceState | null> {
    const id = await this.resolveContextId(idOrSlug);
    if (!id) return null;
    const commits = await this.readCommitsInternal(id);
    return buildWorkspaceState(commits);
  }

  async commit(
    command: CommitCommand,
  ): Promise<{ commit: WorkspaceCommit; state: WorkspaceState }> {
    return withStorageLock(async () => {
      const ids = await this.readContextIds();
      const existingCommits = await this.readCommitsInternal(command.contextId);
      const currentRevision =
        existingCommits.length > 0
          ? Math.max(...existingCommits.map((c) => c.revision))
          : 0;

      const nextCommit = buildCommit({
        contextId: command.contextId,
        expectedRevision: command.expectedRevision,
        currentRevision,
        author: command.author,
        summary: command.summary,
        events: command.events,
      });

      const updatedCommits = [...existingCommits, nextCommit].sort(
        (a, b) => a.revision - b.revision,
      );
      const nextState = buildWorkspaceState(updatedCommits);
      if (!nextState) {
        throw new Error("Commit did not produce a valid workspace state.");
      }

      if (!ids.includes(command.contextId)) {
        await idbSet(V2_CONTEXT_IDS_KEY, [...ids, command.contextId]);
      }
      await idbSet(commitsKey(command.contextId), updatedCommits);
      return { commit: nextCommit, state: nextState };
    });
  }

  async listPending(idOrSlug: Id): Promise<PendingProposal[]> {
    const id = await this.resolveContextId(idOrSlug);
    if (!id) return [];
    const raw = await idbGet<PendingProposal[]>(pendingKey(id));
    return Array.isArray(raw) ? raw : [];
  }

  async stageProposal(
    idOrSlug: Id,
    proposal: Omit<PendingProposal, "id" | "contextId" | "stagedAt">,
  ): Promise<PendingProposal> {
    return withStorageLock(async () => {
      const id = (await this.resolveContextId(idOrSlug)) ?? idOrSlug;
      const raw = await idbGet<PendingProposal[]>(pendingKey(id));
      const existing = Array.isArray(raw) ? raw : [];
      const dup = existing.find((p) => p.fingerprint === proposal.fingerprint);
      if (dup) return dup;

      const created: PendingProposal = {
        ...proposal,
        id: createDomainId("prop"),
        contextId: id,
        stagedAt: new Date().toISOString(),
      };
      await idbSet(pendingKey(id), [...existing, created]);
      return created;
    });
  }

  async dismissProposal(idOrSlug: Id, proposalId: Id): Promise<boolean> {
    return withStorageLock(async () => {
      const id = await this.resolveContextId(idOrSlug);
      if (!id) return false;
      const raw = await idbGet<PendingProposal[]>(pendingKey(id));
      const existing = Array.isArray(raw) ? raw : [];
      const next = existing.filter((p) => p.id !== proposalId);
      if (next.length === existing.length) return false;
      if (next.length === 0) await idbDelete(pendingKey(id));
      else await idbSet(pendingKey(id), next);
      return true;
    });
  }

  async putAsset(
    bytes: Uint8Array,
    meta: Omit<Asset, "hash" | "sizeBytes" | "createdAt">,
  ): Promise<Asset> {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: meta.mimeType });
    const hash = await computeBlobSha256(blob);

    await idbPutMedia(hash, {
      blob,
      mimeType: meta.mimeType,
      createdAt: Date.now(),
    });

    const asset: Asset = {
      hash,
      mimeType: meta.mimeType,
      sizeBytes: bytes.byteLength,
      originalFilename: meta.originalFilename,
      isOriginal: meta.isOriginal,
      previewHash: meta.previewHash,
      transcript: meta.transcript,
      createdAt: new Date().toISOString(),
      extensions: meta.extensions,
    };

    await withStorageLock(async () => {
      const allMeta = await this.readAssetsMeta();
      if (!allMeta[hash]) {
        await idbSet(V2_ASSETS_META_KEY, { ...allMeta, [hash]: asset });
      }
    });

    return asset;
  }

  async getAsset(hash: AssetHash): Promise<StoredAssetResult | null> {
    const rec = await idbGetMedia(hash);
    if (!rec) return null;
    const allMeta = await this.readAssetsMeta();
    const buf = await rec.blob.arrayBuffer();
    const asset: Asset = allMeta[hash] ?? {
      hash,
      mimeType: rec.mimeType,
      sizeBytes: buf.byteLength,
      isOriginal: true,
      createdAt: new Date(rec.createdAt).toISOString(),
    };
    return { asset, bytes: new Uint8Array(buf) };
  }
}

export const indexedDbRepository = new IndexedDbRepository();
