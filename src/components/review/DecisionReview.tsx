import { useMemo, useState } from "react";
import { AlertTriangle, RotateCcw, Snowflake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReviewService } from "@/services/ReviewService";
import type { WorkspaceState } from "@/domain/types";

interface DecisionReviewProps {
  state: WorkspaceState;
  onReviveCold?: (entryCodeOrId: string) => Promise<void>;
}

/**
 * Surfaces structured-value conflicts, supersession conflicts, missing
 * rejection reasons, and recoverable Cold History entries.
 */
export function DecisionReview({ state, onReviveCold }: DecisionReviewProps) {
  const [showCold, setShowCold] = useState(false);
  const summary = useMemo(() => new ReviewService().inspectSpace(state), [state]);

  const hasIssues =
    summary.conflicts.length > 0 ||
    summary.supersessionIssues.length > 0 ||
    summary.requiredMissingReason.length > 0 ||
    summary.coldEntries.length > 0;

  if (!hasIssues) return null;

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <AlertTriangle size={13} className={summary.conflicts.length > 0 ? "text-[var(--ara-recording)]" : "text-muted-foreground"} aria-hidden />
          Decision review
        </h3>
        {summary.coldEntries.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCold((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <Snowflake size={11} aria-hidden />
            Cold history ({summary.coldEntries.length})
          </button>
        )}
      </div>

      {summary.conflicts.map((conflict) => (
        <div
          key={conflict.decisionKey}
          className="rounded border border-[var(--ara-recording)]/40 bg-background p-3 text-xs space-y-1"
        >
          <p className="font-medium text-[var(--ara-recording)]">
            Conflicting values for key “{conflict.decisionKey}” ({conflict.codes.join(", ")})
          </p>
          <p className="text-muted-foreground">{conflict.reason}</p>
          <p className="text-[11px] font-mono-meta text-muted-foreground">
            {conflict.values.join("  vs  ")}
          </p>
        </div>
      ))}

      {summary.supersessionIssues.map((issue) => (
        <div
          key={issue.targetCode}
          className="rounded border border-[var(--ara-recording)]/40 bg-background p-3 text-xs space-y-1"
        >
          <p className="font-medium text-[var(--ara-recording)]">
            Competing replacements for {issue.targetCode}
          </p>
          <p className="text-muted-foreground">
            Active entries claiming to replace {issue.targetCode}: {issue.competingCodes.join(", ")}
          </p>
        </div>
      ))}

      {summary.requiredMissingReason.map((entry) => (
        <div
          key={entry.id}
          className="rounded border border-[var(--ara-hairline-hi)] bg-background p-3 text-xs"
        >
          <p className="text-foreground">
            <span className="font-mono-meta mr-1.5">{entry.code}</span>
            is rejected without a recorded reason: {entry.text}
          </p>
        </div>
      ))}

      {showCold && summary.coldEntries.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--ara-hairline)]">
          <p className="text-[11px] text-muted-foreground">
            Paused explorations excluded from Quick summaries (still searchable).
          </p>
          {summary.coldEntries.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-2 rounded border border-[var(--ara-hairline)] bg-background px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="text-foreground truncate">
                  <span className="font-mono-meta text-muted-foreground mr-1.5">{entry.code}</span>
                  {entry.text}
                </p>
              </div>
              {onReviveCold && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void onReviveCold(entry.code)}
                  className="h-7 text-[11px] border-[var(--ara-hairline)] shrink-0"
                >
                  <RotateCcw size={11} className="mr-1" />
                  Bring back
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
