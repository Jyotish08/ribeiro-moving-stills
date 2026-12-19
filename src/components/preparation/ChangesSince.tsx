import { GitCommitHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { HandoffDiff } from "@/domain/compareHandoffs";

interface ChangesSinceProps {
  diff: HandoffDiff;
  shareMode: "changes_only" | "everything";
  onChangeMode: (mode: "changes_only" | "everything") => void;
}

/**
 * Displays Added / Changed / Unchanged / Changed decisions since the last
 * frozen snapshot with clean [Share changes only] and [Share everything] controls.
 */
export function ChangesSince({
  diff,
  shareMode,
  onChangeMode,
}: ChangesSinceProps) {
  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <GitCommitHorizontal size={13} aria-hidden />
          Changes since last snapshot (rev {diff.previousRevision} → {diff.currentRevision})
        </h3>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={shareMode === "changes_only" ? "default" : "outline"}
            onClick={() => onChangeMode("changes_only")}
            className="h-7 text-[11px] border-[var(--ara-hairline)]"
          >
            Share changes only
          </Button>
          <Button
            type="button"
            size="sm"
            variant={shareMode === "everything" ? "default" : "outline"}
            onClick={() => onChangeMode("everything")}
            className="h-7 text-[11px] border-[var(--ara-hairline)]"
          >
            Share everything
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Added</p>
          <p className="text-sm font-medium text-foreground">{diff.added.length}</p>
        </div>
        <div className="rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Changed</p>
          <p className="text-sm font-medium text-foreground">{diff.changed.length}</p>
        </div>
        <div className="rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Unchanged</p>
          <p className="text-sm font-medium text-foreground">{diff.unchanged.length}</p>
        </div>
        <div className="rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Changed decisions</p>
          <p className="text-sm font-medium text-foreground">{diff.changedDecisions.length}</p>
        </div>
      </div>
    </section>
  );
}
