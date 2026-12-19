import { ArrowRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PreparationVersionCheck } from "@/domain/resolveVersions";

interface ResolveVersionsProps {
  check: PreparationVersionCheck;
  onUseCurrentVersion: (refId: string, newMomentId: string) => void;
}

/**
 * Calm prompt surfaced when a newer explicitly approved version exists
 * for a saved setup (Previous -> Current, [Use current version]).
 */
export function ResolveVersions({
  check,
  onUseCurrentVersion,
}: ResolveVersionsProps) {
  const actionable = check.notices.filter(
    (n) =>
      n.status === "newer_approved_available" ||
      n.status === "missing" ||
      n.status === "stale_selection",
  );
  if (actionable.length === 0) return null;

  return (
    <section className="rounded-md border border-[var(--ara-hairline-hi)] bg-[var(--ara-surface)] p-4 space-y-2.5">
      <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
        <RefreshCw size={13} aria-hidden />
        Version updates in this setup ({actionable.length})
      </h3>
      <div className="space-y-2">
        {actionable.map((n) => (
          <div
            key={n.ref.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--ara-hairline)] bg-background px-3 py-2 text-xs"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-foreground inline-flex flex-wrap items-center gap-1.5">
                <span className="truncate">{n.previousTitle || n.ref.label || n.ref.targetId}</span>
                {n.status === "newer_approved_available" && n.resolvedTitle && (
                  <>
                    <ArrowRight size={11} className="text-muted-foreground" />
                    <span className="font-medium truncate">{n.resolvedTitle}</span>
                  </>
                )}
              </p>
              {n.reason && <p className="text-[11px] text-muted-foreground">{n.reason}</p>}
            </div>
            {n.status === "newer_approved_available" && n.resolvedMomentId && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onUseCurrentVersion(n.ref.id, n.resolvedMomentId!)}
                className="h-7 text-[11px] border-[var(--ara-hairline)]"
              >
                Use current version
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
