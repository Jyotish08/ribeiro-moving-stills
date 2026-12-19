import { createLedgerEntry } from "../domain/decisions.js";
import type { Id, PendingProposal, WorkspaceState } from "../domain/types.js";
import type { MemoryRepository } from "../storage/MemoryRepository.js";

export interface AssessedProposal {
  proposal: PendingProposal;
  isStale: boolean;
  staleReason?: string;
  exactDuplicateOfId?: Id;
  conflictWithId?: Id;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?'"`()[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Manages pending AI/clipboard/import proposals persistently across restarts.
 * Reassesses proposals whose `basedOnRevision` is older than current before
 * presenting them for human review. Only human commands can commit or withdraw.
 */
export class ProposalService {
  constructor(private readonly repo: MemoryRepository) {}

  async stageProposal(
    contextId: Id,
    proposal: Omit<PendingProposal, "id" | "contextId" | "stagedAt">,
  ): Promise<PendingProposal> {
    return this.repo.stageProposal(contextId, proposal);
  }

  async listReassessedProposals(contextId: Id): Promise<AssessedProposal[]> {
    const state = await this.repo.getState(contextId);
    if (!state) return [];
    const pending = await this.repo.listPending(contextId);
    return this.reassessAgainstState(pending, state);
  }

  reassessAgainstState(
    proposals: PendingProposal[],
    state: WorkspaceState,
  ): AssessedProposal[] {
    const currentRev = state.context.revision;
    const activeDecisions = state.decisions.filter((d) => !d.withdrawn);

    return proposals.map((proposal) => {
      const isStale =
        proposal.basedOnRevision !== undefined && proposal.basedOnRevision < currentRev;
      const staleReason = isStale
        ? `Prepared against revision ${proposal.basedOnRevision}, but this Space is now at revision ${currentRev}. Please review before approving.`
        : undefined;

      const norm = normalizeText(proposal.text);
      const dup = activeDecisions.find(
        (d) =>
          !proposal.supersedes &&
          d.state === proposal.state &&
          normalizeText(d.text) === norm,
      );

      const conflict =
        proposal.decisionKey && !proposal.supersedes
          ? activeDecisions.find(
              (d) =>
                d.decisionKey?.toLowerCase() === proposal.decisionKey!.toLowerCase() &&
                d.structuredValue &&
                proposal.structuredValue &&
                d.structuredValue.trim().toLowerCase() !==
                  proposal.structuredValue.trim().toLowerCase(),
            )
          : undefined;

      return {
        proposal,
        isStale,
        staleReason,
        exactDuplicateOfId: dup?.id,
        conflictWithId: conflict?.id,
      };
    });
  }

  /**
   * HUMAN-ONLY commit gate. Requires `actor: "human"` and never allows
   * autonomous AI callers to approve their own staged proposals.
   */
  async approveProposalAsHuman(
    contextId: Id,
    proposalId: Id,
    options: { actor: "human"; overrideText?: string; overrideReason?: string },
  ): Promise<WorkspaceState> {
    if (options.actor !== "human") {
      throw new Error("Only a human can approve and commit staged proposals.");
    }
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const pending = await this.repo.listPending(contextId);
    const proposal = pending.find((p) => p.id === proposalId);
    if (!proposal) throw new Error(`Pending proposal not found: ${proposalId}`);

    const now = new Date().toISOString();
    const entry = createLedgerEntry(
      state.decisions,
      {
        contextId: state.context.id,
        state: proposal.state,
        text: options.overrideText ?? proposal.text,
        reason: options.overrideReason ?? proposal.reason,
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
      summary: `Approved proposal ${proposal.id} as ${entry.code}`,
      events: [{ type: "decision.added", entry }],
    });
    await this.repo.dismissProposal(state.context.id, proposal.id);
    return res.state;
  }

  async dismissProposal(contextId: Id, proposalId: Id): Promise<boolean> {
    return this.repo.dismissProposal(contextId, proposalId);
  }
}
