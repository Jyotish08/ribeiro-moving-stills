import { buildAllProjections } from "../domain/projections";
import type { Asset, Id, WorkspaceCommit, WorkspaceState } from "../domain/types";
import type { MemoryRepository } from "../storage/MemoryRepository";

export interface ExportedWorkspaceBundle {
  schemaVersion: 2;
  exportedAt: string;
  state: WorkspaceState;
  commits: WorkspaceCommit[];
  assets: Array<{ asset: Asset; base64: string }>;
  markdown: {
    current: string;
    working: string;
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface ImportedCapsuleReview {
  contextId: Id;
  contextName: string;
  localRevision: number;
  importedRevision: number;
  status: "new_space" | "up_to_date" | "incoming_newer" | "incoming_older" | "diverged";
  newCommitCount: number;
  newMomentIds: Id[];
  newDecisionIds: Id[];
  warning?: string;
}

export class ExportService {
  constructor(private readonly repo: MemoryRepository) {}

  /**
   * Inspects an imported Space capsule against local state without mutating anything.
   * Ensures an older imported copy never silently overwrites newer local revisions.
   */
  async inspectImportedBundle(
    bundle: ExportedWorkspaceBundle,
    targetRepo: MemoryRepository = this.repo,
  ): Promise<ImportedCapsuleReview> {
    const localState = await targetRepo.getState(bundle.state.context.id);
    const importedRevision = bundle.state.context.revision;

    if (!localState) {
      return {
        contextId: bundle.state.context.id,
        contextName: bundle.state.context.name,
        localRevision: 0,
        importedRevision,
        status: "new_space",
        newCommitCount: bundle.commits.length,
        newMomentIds: bundle.state.moments.map((m) => m.id),
        newDecisionIds: bundle.state.decisions.map((d) => d.id),
      };
    }

    const localRev = localState.context.revision;
    const localCommits = await targetRepo.getCommits(bundle.state.context.id);
    const localCommitIds = new Set(localCommits.map((c) => c.id));
    const localMomentIds = new Set(localState.moments.map((m) => m.id));
    const localDecisionIds = new Set(localState.decisions.map((d) => d.id));

    const newCommits = bundle.commits.filter((c) => !localCommitIds.has(c.id));
    const newMomentIds = bundle.state.moments
      .filter((m) => !localMomentIds.has(m.id))
      .map((m) => m.id);
    const newDecisionIds = bundle.state.decisions
      .filter((d) => !localDecisionIds.has(d.id))
      .map((d) => d.id);

    // Check commit ID divergence at shared revisions
    const localByRev = new Map(localCommits.map((c) => [c.revision, c.id]));
    const hasDivergentHistory = bundle.commits.some(
      (c) => localByRev.has(c.revision) && localByRev.get(c.revision) !== c.id,
    );

    if (hasDivergentHistory) {
      return {
        contextId: bundle.state.context.id,
        contextName: bundle.state.context.name,
        localRevision: localRev,
        importedRevision,
        status: "diverged",
        newCommitCount: newCommits.length,
        newMomentIds,
        newDecisionIds,
        warning:
          "This copy has a diverged history from your local Space. Review before importing; local revisions will not be overwritten.",
      };
    }

    if (importedRevision < localRev) {
      return {
        contextId: bundle.state.context.id,
        contextName: bundle.state.context.name,
        localRevision: localRev,
        importedRevision,
        status: "incoming_older",
        newCommitCount: 0,
        newMomentIds: [],
        newDecisionIds: [],
        warning: `Imported copy is older (rev ${importedRevision}) than your local Space (rev ${localRev}). Nothing will be overwritten.`,
      };
    }

    if (importedRevision === localRev) {
      return {
        contextId: bundle.state.context.id,
        contextName: bundle.state.context.name,
        localRevision: localRev,
        importedRevision,
        status: "up_to_date",
        newCommitCount: 0,
        newMomentIds: [],
        newDecisionIds: [],
      };
    }

    return {
      contextId: bundle.state.context.id,
      contextName: bundle.state.context.name,
      localRevision: localRev,
      importedRevision,
      status: "incoming_newer",
      newCommitCount: newCommits.length,
      newMomentIds,
      newDecisionIds,
    };
  }

  async exportBundle(contextId: Id): Promise<ExportedWorkspaceBundle> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const commits = await this.repo.getCommits(state.context.id);
    const projections = buildAllProjections(state);

    const assets: ExportedWorkspaceBundle["assets"] = [];
    for (const hash of Object.keys(state.assets)) {
      const stored = await this.repo.getAsset(hash);
      if (stored) {
        assets.push({ asset: stored.asset, base64: bytesToBase64(stored.bytes) });
      }
    }

    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      state,
      commits,
      assets,
      markdown: {
        current: projections.currentMd,
        working: projections.workingMd,
      },
    };
  }

  async restoreBundle(
    bundle: ExportedWorkspaceBundle,
    targetRepo: MemoryRepository = this.repo,
  ): Promise<WorkspaceState> {
    const review = await this.inspectImportedBundle(bundle, targetRepo);
    if (review.status === "diverged") {
      throw new Error(
        review.warning ??
          "Cannot auto-merge diverged Space histories without explicit review.",
      );
    }

    for (const item of bundle.assets) {
      const bytes = base64ToBytes(item.base64);
      await targetRepo.putAsset(bytes, {
        mimeType: item.asset.mimeType,
        originalFilename: item.asset.originalFilename,
        isOriginal: item.asset.isOriginal,
        previewHash: item.asset.previewHash,
        transcript: item.asset.transcript,
      });
    }

    // Never overwrite a newer local Space when importing an older capsule
    if (review.status === "incoming_older" || review.status === "up_to_date") {
      const current = await targetRepo.getState(bundle.state.context.id);
      if (current) return current;
    }

    const sortedCommits = [...bundle.commits].sort((a, b) => a.revision - b.revision);
    let lastState: WorkspaceState | null = null;
    for (const c of sortedCommits) {
      const existingRev = (await targetRepo.getRevision(bundle.state.context.id)) ?? 0;
      if (c.revision <= existingRev) continue;
      const res = await targetRepo.commit({
        contextId: bundle.state.context.id,
        expectedRevision: existingRev,
        author: c.author,
        summary: c.summary,
        events: c.events,
      });
      lastState = res.state;
    }

    if (!lastState) {
      lastState = await targetRepo.getState(bundle.state.context.id);
    }
    if (!lastState) throw new Error("Restored bundle contained no valid commits.");
    return lastState;
  }
}
