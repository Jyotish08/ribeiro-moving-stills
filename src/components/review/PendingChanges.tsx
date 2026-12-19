import { AlertTriangle, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DIFF_BUCKET_LABEL, type ClassifiedDiffItem } from "@/lib/memory/pullback";

interface PendingChangesProps {
  items: ClassifiedDiffItem[];
  onApprove?: (tempId: string) => void;
  onDismiss?: (tempId: string) => void;
}

/**
 * Cleanly groups pending updates into New, Changed, and Needs checking while
 * keeping exact duplicates suppressed internally.
 */
export function PendingChanges({
  items,
  onApprove,
  onDismiss,
}: PendingChangesProps) {
  const visible = items.filter((c) => c.bucket !== "duplicate");
  const suppressedCount = items.length - visible.length;

  if (items.length === 0) return null;

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <h3 className="font-medium text-foreground">
          Pending changes ({visible.length})
        </h3>
        {suppressedCount > 0 && (
          <span className="text-[10px] font-mono-meta text-muted-foreground">
            {suppressedCount} exact duplicate(s) suppressed
          </span>
        )}
      </div>

      <div className="space-y-2">
        {visible.map((c) => {
          const isCheck = c.bucket === "conflict";
          return (
            <div
              key={c.item.tempId}
              className="rounded border border-[var(--ara-hairline)] bg-background p-3 text-xs space-y-1.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={
                    isCheck
                      ? "px-1.5 py-0.5 rounded border border-[var(--ara-recording)] text-[10px] font-mono-meta text-[var(--ara-recording)]"
                      : "px-1.5 py-0.5 rounded border border-[var(--ara-hairline-hi)] text-[10px] font-mono-meta text-foreground"
                  }
                >
                  {DIFF_BUCKET_LABEL[c.bucket]}
                </span>
                <span className="text-[10px] font-mono-meta uppercase text-muted-foreground">
                  {c.item.state}
                </span>
                {c.item.decisionKey && (
                  <span className="text-[10px] font-mono-meta text-muted-foreground">
                    key:{c.item.decisionKey}
                  </span>
                )}
              </div>

              <p className="text-foreground">{c.item.text}</p>
              {c.item.reason && (
                <p className="text-muted-foreground">Reason: {c.item.reason}</p>
              )}

              {c.conflictReasons.length > 0 && (
                <div className="space-y-0.5 pt-1">
                  {c.conflictReasons.map((r, i) => (
                    <p
                      key={i}
                      className="text-[11px] text-[var(--ara-recording)] inline-flex items-start gap-1"
                    >
                      <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                      <span>{r}</span>
                    </p>
                  ))}
                </div>
              )}

              {(onApprove || onDismiss) && (
                <div className="flex items-center justify-end gap-1.5 pt-1">
                  {onDismiss && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => onDismiss(c.item.tempId)}
                      className="h-7 text-[11px]"
                    >
                      <X size={11} className="mr-1" />
                      Dismiss
                    </Button>
                  )}
                  {onApprove && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onApprove(c.item.tempId)}
                      className="h-7 text-[11px]"
                    >
                      <Check size={11} className="mr-1" />
                      Approve
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
