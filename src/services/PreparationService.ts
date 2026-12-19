import { buildHandoffSnapshot, resolvePreparation } from "../domain/preparations";
import { extractRequirementsFromText } from "../domain/requirements";
import {
  checkPreparationVersions,
  type PreparationVersionCheck,
} from "../domain/resolveVersions";
import {
  createDomainId,
  type HandoffSnapshot,
  type Id,
  type Preparation,
  type PreparationItemRef,
  type Requirement,
  type WorkspaceState,
} from "../domain/types";
import type { MemoryRepository } from "../storage/MemoryRepository";

export interface SavePreparationInput {
  id?: Id;
  name: string;
  objective?: string;
  instructionsText?: string;
  requirements?: Requirement[];
  items: PreparationItemRef[];
  includeDecisions?: boolean;
  excludePrivate?: boolean;
  excludeSuperseded?: boolean;
  excludeUnrelatedVersions?: boolean;
  lastSnapshotId?: Id;
}

export class PreparationService {
  constructor(private readonly repo: MemoryRepository) {}

  extractChecklist(instructionsText: string): Requirement[] {
    return extractRequirementsFromText(instructionsText);
  }

  preview(state: WorkspaceState, prep: Preparation) {
    return resolvePreparation(state, prep);
  }

  checkVersions(state: WorkspaceState, prep: Preparation): PreparationVersionCheck {
    return checkPreparationVersions(state, prep);
  }

  async savePreparation(
    contextId: Id,
    input: SavePreparationInput,
  ): Promise<{ preparation: Preparation; state: WorkspaceState }> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const now = new Date().toISOString();
    const preparation: Preparation = {
      id: input.id ?? createDomainId("prep"),
      contextId: state.context.id,
      name: input.name.trim() || "Saved Setup",
      objective: input.objective?.trim() || undefined,
      instructionsText: input.instructionsText,
      requirements: input.requirements ?? [],
      items: input.items,
      includeDecisions: input.includeDecisions ?? true,
      excludePrivate: input.excludePrivate ?? true,
      excludeSuperseded: input.excludeSuperseded ?? true,
      excludeUnrelatedVersions: input.excludeUnrelatedVersions ?? true,
      ...(input.lastSnapshotId ? { lastSnapshotId: input.lastSnapshotId } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Saved setup "${preparation.name}"`,
      events: [{ type: "preparation.upserted", preparation }],
    });
    return { preparation, state: res.state };
  }

  async finalizeSnapshot(
    contextId: Id,
    preparation: Preparation,
  ): Promise<{ snapshot: HandoffSnapshot; state: WorkspaceState }> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const snapshot = buildHandoffSnapshot(state, preparation);
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Finalized handoff snapshot "${snapshot.title}"`,
      events: [{ type: "snapshot.finalized", snapshot }],
    });
    return { snapshot, state: res.state };
  }
}
