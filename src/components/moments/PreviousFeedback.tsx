import { useMemo, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { findRepeatWarnings, type RepeatWarning } from "@/domain/repeatWarnings";
import type { Moment, WorkspaceState } from "@/domain/types";

interface PreviousFeedbackProps {
  state: WorkspaceState;
  moment?: Moment;
  draftText?: string;
  decisionKey?: string;
  preparationId?: string;
  onJumpToMoment?: (momentId: string) => void;
}

/**
 * Context-scoped "You changed this before" warnings triggered only by
 * explicit lineage, shared decisionKey, exact phrases, text ranges,
 * linked rejected choices, or prior preparation rules.
 */
export function PreviousFeedback({
  state,
  moment,
  draftText,
  decisionKey,
  preparationId,
  onJumpToMoment,
}: PreviousFeedbackProps) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const warnings = useMemo<RepeatWarning[]>(
    () =>
      findRepeatWarnings(state, {
        moment,
        draftText,
        decisionKey,
        preparationId,
        dismissedIds,
      }),
    [state, moment, draftText, decisionKey, preparationId, dismissedIds],
  );

  if (warnings.length === 0) return null;

  return (
    <section className="rounded-md border border-[var(--ara-recording)]/40 bg-[var(--ara-surface)] p-4 space-y-2.5">
      <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ara-recording)]">
        <AlertTriangle size={13} aria-hidden />
        You changed this before ({warnings.length})
      </h3>

      <div className="space-y-2">
        {warnings.map((w) => {
          const isExpanded = expandedId === w.id;
          return (
            <div
              key={w.id}
              className="rounded border border-[var(--ara-hairline)] bg-background p-3 text-xs space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-foreground">{w.headline}</p>
                  <p className="text-muted-foreground mt-0.5">{w.detail}</p>
                </div>
                <span className="text-[10px] font-mono-meta text-[var(--ara-ink-muted)] shrink-0">
                  {w.trigger.replace(/_/g, " ")}
                </span>
              </div>

              {isExpanded && w.passage && (
                <blockquote className="border-l-2 border-[var(--ara-recording)]/60 pl-2.5 text-muted-foreground italic">
                  “{w.passage}”
                </blockquote>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {w.passage && (
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : w.id)}
                    className="text-[11px] text-foreground hover:opacity-80 underline underline-offset-2"
                  >
                    {isExpanded ? "Hide passage" : "Show passage"}
                  </button>
                )}
                {w.sourceMomentId && onJumpToMoment && (
                  <button
                    type="button"
                    onClick={() => onJumpToMoment(w.sourceMomentId!)}
                    className="text-[11px] text-foreground hover:opacity-80 underline underline-offset-2"
                  >
                    Review previous decision
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setDismissedIds((prev) => new Set([...prev, w.id]))
                  }
                  className="ml-auto inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  <Check size={11} aria-hidden />
                  Already addressed
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
