import { createLedgerEntry, type CreateLedgerEntryInput } from "../domain/decisions";
import { createMultiParentMoment } from "../domain/lineage";
import { analyzeIntake, createVersionFamily, setApprovedCurrentVersion } from "../domain/moments";
import { createAnchoredSelection, type CreateSelectionInput } from "../domain/selections";
import {
  createDomainId,
  slugifyName,
  type Context,
  type Id,
  type MaterialSelection,
  type Moment,
  type MomentKind,
  type PendingProposal,
  type WorkspaceState,
} from "../domain/types";
import type { MemoryRepository } from "../storage/MemoryRepository";

export class MemoryService {
  constructor(private readonly repo: MemoryRepository) {}

  async listSpaces(): Promise<Context[]> {
    return this.repo.listContexts();
  }

  async getSpaceState(idOrSlug: Id): Promise<WorkspaceState | null> {
    return this.repo.getState(idOrSlug);
  }

  async createSpace(
    name: string,
    options?: { objective?: string; temporary?: boolean },
  ): Promise<WorkspaceState> {
    const id = createDomainId("ctx");
    const now = new Date().toISOString();
    const context: Context = {
      id,
      schemaVersion: 2,
      slug: `${slugifyName(name)}-${id.slice(-4)}`,
      name: name.trim() || "Untitled Space",
      objective: options?.objective?.trim() || undefined,
      revision: 0,
      temporary: options?.temporary,
      visibility: "summary_allowed",
      createdAt: now,
      updatedAt: now,
    };

    const { state } = await this.repo.commit({
      contextId: id,
      expectedRevision: 0,
      author: "user",
      summary: `Created space "${context.name}"`,
      events: [{ type: "context.created", context }],
    });
    return state;
  }

  async addDecision(
    contextId: Id,
    input: Omit<CreateLedgerEntryInput, "contextId">,
  ): Promise<WorkspaceState> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const entry = createLedgerEntry(
      state.decisions,
      { ...input, contextId: state.context.id },
      state.context.revision + 1,
    );
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Added ${entry.code} (${entry.state})`,
      events: [{ type: "decision.added", entry }],
    });
    return res.state;
  }

  async withdrawDecision(contextId: Id, entryIdOrCode: string): Promise<WorkspaceState> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Withdrew ${entryIdOrCode}`,
      events: [
        {
          type: "decision.withdrawn",
          entryIdOrCode,
          withdrawnAt: new Date().toISOString(),
        },
      ],
    });
    return res.state;
  }

  async approveProposal(contextId: Id, proposal: PendingProposal): Promise<WorkspaceState> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const now = new Date().toISOString();
    const entry = createLedgerEntry(
      state.decisions,
      {
        contextId: state.context.id,
        state: proposal.state,
        text: proposal.text,
        reason: proposal.reason,
        evidenceQuote: proposal.evidenceQuote,
        delivery: proposal.delivery,
        supersedes: proposal.supersedes,
        cold: proposal.cold,
        required: proposal.required,
        decisionKey: proposal.decisionKey,
        structuredValue: proposal.structuredValue,
        relatedMomentIds: proposal.relatedMomentIds,
        relatedSelectionIds: proposal.relatedSelectionIds,
        visibility: proposal.visibility,
        source: {
          kind: "ai_proposal_approved",
          ref: proposal.sourceRef,
          actor: proposal.sourceActor,
          approvedAt: now,
          excerptVerified: false,
        },
      },
      state.context.revision + 1,
      now,
    );
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Approved AI proposal ${proposal.id} as ${entry.code}`,
      events: [{ type: "decision.added", entry }],
    });
    await this.repo.dismissProposal(state.context.id, proposal.id);
    return res.state;
  }

  async setCurrentVersion(
    contextId: Id,
    label: string,
    memberMomentIds: Id[],
    currentMomentId: Id,
    existingFamilyId?: Id,
  ): Promise<WorkspaceState> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const existing = existingFamilyId
      ? state.versionFamilies.find((f) => f.id === existingFamilyId)
      : undefined;
    const family = existing
      ? setApprovedCurrentVersion(existing, currentMomentId)
      : createVersionFamily(state.context.id, label, memberMomentIds, currentMomentId);

    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Set approved version for "${family.label}"`,
      events: [
        { type: "versionFamily.upserted", family },
        ...memberMomentIds.map((momentId) => ({
          type: "moment.updated" as const,
          momentId,
          patch: { versionFamilyId: family.id },
        })),
      ],
    });
    return res.state;
  }

  analyzeSpaceIntake(state: WorkspaceState) {
    return analyzeIntake(state.moments);
  }

  async saveSelection(
    contextId: Id,
    input: Omit<CreateSelectionInput, "contextId">,
  ): Promise<{ selection: MaterialSelection; state: WorkspaceState }> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const selection = createAnchoredSelection({
      ...input,
      contextId: state.context.id,
      sourceRevision: input.sourceRevision ?? state.context.revision,
    });
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Saved reusable part (${selection.anchor.kind})`,
      events: [{ type: "selection.added", selection }],
    });
    return { selection, state: res.state };
  }

  async createDerivedMoment(
    contextId: Id,
    input: {
      title: string;
      body?: string;
      kind?: MomentKind;
      parentMomentIds: Id[];
      contextNote?: string;
    },
  ): Promise<{ moment: Moment; state: WorkspaceState }> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const moment = createMultiParentMoment(
      {
        contextId: state.context.id,
        kind: input.kind ?? "mixed",
        title: input.title,
        body: input.body,
        parentMomentIds: input.parentMomentIds,
        contextNote: input.contextNote,
      },
      state.moments,
    );
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Created derived item "${moment.title ?? moment.id}" from ${moment.parentMomentIds.length} source(s)`,
      events: [{ type: "moment.added", moment }],
    });
    return { moment, state: res.state };
  }

  async reviveColdDecision(contextId: Id, entryIdOrCode: string): Promise<WorkspaceState> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const existing = state.decisions.find(
      (d) => d.id === entryIdOrCode || d.code.toUpperCase() === entryIdOrCode.toUpperCase(),
    );
    if (!existing) throw new Error(`Decision not found: ${entryIdOrCode}`);
    const entry = createLedgerEntry(
      state.decisions,
      {
        contextId: state.context.id,
        state: existing.state,
        text: existing.text,
        reason: existing.reason,
        evidenceQuote: existing.evidenceQuote,
        delivery: existing.delivery,
        supersedes: existing.code,
        cold: false,
        required: existing.required,
        decisionKey: existing.decisionKey,
        structuredValue: existing.structuredValue,
        relatedMomentIds: existing.relatedMomentIds,
        relatedSelectionIds: existing.relatedSelectionIds,
        visibility: existing.visibility,
      },
      state.context.revision + 1,
    );
    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Brought ${existing.code} back from Cold History as ${entry.code}`,
      events: [{ type: "decision.added", entry }],
    });
    return res.state;
  }
}
