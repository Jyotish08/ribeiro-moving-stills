import { useState } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AssessedProposal } from "@/services/ProposalService";

interface ProposalReviewProps {
  proposals: AssessedProposal[];
  busy?: boolean;
  onApprove: (proposalId: string, editedText?: string) => Promise<void>;
  onDismiss: (proposalId: string) => Promise<void>;
}

/**
 * Human approval screen for staged MCP / clipboard proposals.
 * Surfaces stale-revision warnings, conflict details, and per-item
 * approve / edit / dismiss controls.
 */
export function ProposalReview({
  proposals,
  busy = false,
  onApprove,
  onDismiss,
}: ProposalReviewProps) {
  const [edits, setEdits] = useState<Record<string, string>>({});

  if (proposals.length === 0) {
    return (
      <p className="text-xs text-muted-foreground py-3">
        No pending AI or clipboard proposals waiting for approval.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      {proposals.map(({ proposal, isStale, staleReason, exactDuplicateOfId, conflictWithId }) => {
        const draft = edits[proposal.id] ?? proposal.text;
        return (
          <div
            key={proposal.id}
            className="rounded border border-[var(--ara-hairline)] bg-background p-3 space-y-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-meta text-muted-foreground">
              <span className="uppercase">{proposal.state}</span>
              {proposal.sourceActor && <span>via {proposal.sourceActor}</span>}
              {proposal.basedOnRevision !== undefined && (
                <span>base rev {proposal.basedOnRevision}</span>
              )}
              {exactDuplicateOfId && <span>duplicate</span>}
            </div>

            <textarea
              value={draft}
              onChange={(e) =>
                setEdits((prev) => ({ ...prev, [proposal.id]: e.target.value }))
              }
              rows={2}
              className="w-full rounded border border-[var(--ara-hairline)] bg-[var(--ara-surface)] px-2.5 py-1.5 text-xs text-foreground resize-none"
            />

            {(isStale || conflictWithId) && (
              <div className="space-y-1 text-[11px] text-[var(--ara-recording)]">
                {staleReason && (
                  <p className="inline-flex items-start gap-1">
                    <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                    <span>{staleReason}</span>
                  </p>
                )}
                {conflictWithId && (
                  <p className="inline-flex items-start gap-1">
                    <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                    <span>Conflicts with active entry {conflictWithId} on key “{proposal.decisionKey}”.</span>
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void onDismiss(proposal.id)}
                className="h-7 text-[11px]"
              >
                <X size={11} className="mr-1" />
                Dismiss
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy || !draft.trim()}
                onClick={() => void onApprove(proposal.id, draft.trim())}
                className="h-7 text-[11px]"
              >
                <Check size={11} className="mr-1" />
                Approve
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
