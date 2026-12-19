import { useMemo, useState } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { classifyDiffItems, type DiffBucket } from "@/lib/memory/pullback";
import { getActiveEntries } from "@/lib/memory/compiler";
import type { Context, LedgerEntry, PendingUpdateRecord } from "@/lib/memory/types";
import { cn } from "@/lib/utils";

interface PendingReviewSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: Context | null;
  entries: LedgerEntry[];
  pending: PendingUpdateRecord[];
  busy: boolean;
  onApprove: (pendingIds: string[]) => Promise<void>;
  onReject: (pendingIds: string[]) => Promise<void>;
}

const BUCKET_META: Record<DiffBucket, { label: string; className: string }> = {
  add: {
    label: "+ ADD",
    className: "border-[var(--ara-hairline-hi)] text-foreground",
  },
  supersede: {
    label: "~ SUPERSEDE",
    className: "border-[var(--ara-hairline-hi)] text-foreground",
  },
  conflict: {
    label: "? CHECK",
    className: "border-[var(--ara-recording)] text-[var(--ara-recording)]",
  },
  duplicate: {
    label: "DUPLICATE",
    className: "border-[var(--ara-hairline)] text-[var(--ara-ink-muted)]",
  },
};

export function PendingReviewSheet({
  open,
  onOpenChange,
  context,
  entries,
  pending,
  busy,
  onApprove,
  onReject,
}: PendingReviewSheetProps) {
  const [deselected, setDeselected] = useState<Set<string>>(new Set());

  const activeEntries = useMemo(() => getActiveEntries(entries, false), [entries]);

  const classified = useMemo(() => {
    if (!context || pending.length === 0) return [];
    const drafts = pending.map((p) => ({
      tempId: p.pendingId,
      selected: !deselected.has(p.pendingId),
      state: p.state,
      text: p.text,
      reason: p.reason,
      evidenceQuote: p.evidenceQuote,
      delivery: p.delivery,
      supersedes: p.supersedes,
      required: p.required,
      decisionKey: p.decisionKey,
      structuredValue: p.structuredValue,
      origin: p.origin,
      sourceRef: p.sourceRef,
      excerptVerified: p.excerptVerified,
      basedOnRevision: p.basedOnRevision,
    }));
    return classifyDiffItems(drafts, activeEntries, 0.55, context.revision).map((c, idx) => ({
      record: pending[idx],
      diff: c,
    }));
  }, [context, pending, activeEntries, deselected]);

  const selectedIds = useMemo(
    () =>
      pending
        .filter((p) => !deselected.has(p.pendingId))
        .map((p) => p.pendingId),
    [pending, deselected],
  );

  const toggleItem = (id: string) => {
    setDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl bg-background border-l border-[var(--ara-hairline)] overflow-y-auto"
      >
        <SheetHeader className="pb-4 border-b border-[var(--ara-hairline)]">
          <SheetTitle className="text-lg font-medium tracking-[-0.02em]">
            Pending Proposals ({pending.length})
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {context
              ? `Review staged updates for ${context.name} (REV ${context.revision}). Nothing enters active memory until you approve it.`
              : "Select a context to review staged updates."}
          </SheetDescription>
        </SheetHeader>

        {pending.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            No pending updates waiting for review.
          </div>
        ) : (
          <div className="py-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2">
              <span className="text-[11px] font-mono-meta text-muted-foreground uppercase tracking-wider">
                {selectedIds.length} selected
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy || selectedIds.length === 0}
                  onClick={() => void onReject(selectedIds)}
                  className="text-xs h-8 border-[var(--ara-hairline)]"
                >
                  <X size={13} className="mr-1" />
                  Dismiss selected
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || selectedIds.length === 0}
                  onClick={() => void onApprove(selectedIds)}
                  className="text-xs h-8"
                >
                  <Check size={13} className="mr-1" />
                  Approve & Commit
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {classified.map(({ record, diff }) => {
                const isSelected = !deselected.has(record.pendingId);
                const meta = BUCKET_META[diff.bucket];
                const isMissingRejectReason =
                  record.state === "rejected" && !record.reason?.trim();

                return (
                  <div
                    key={record.pendingId}
                    className={cn(
                      "rounded-md border p-3.5 transition-colors bg-[var(--ara-surface)]",
                      isSelected
                        ? "border-[var(--ara-hairline-hi)]"
                        : "border-[var(--ara-hairline)] opacity-60",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleItem(record.pendingId)}
                        className="mt-1 accent-foreground"
                        aria-label={`Select proposal ${record.pendingId}`}
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded text-[10px] font-mono-meta border",
                              meta.className,
                            )}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[10px] font-mono-meta uppercase text-muted-foreground">
                            {record.state}
                          </span>
                          {record.supersedes && (
                            <span className="text-[10px] font-mono-meta text-muted-foreground">
                              supersedes {record.supersedes}
                            </span>
                          )}
                          {record.decisionKey && (
                            <span className="text-[10px] font-mono-meta text-muted-foreground">
                              key:{record.decisionKey}
                            </span>
                          )}
                          <span className="ml-auto text-[10px] font-mono-meta text-[var(--ara-ink-muted)]">
                            {record.pendingId}
                          </span>
                        </div>

                        <p className="text-sm text-foreground leading-relaxed">{record.text}</p>

                        {record.reason && (
                          <p className="text-xs text-muted-foreground">
                            Reason: {record.reason}
                          </p>
                        )}
                        {record.evidenceQuote && (
                          <p className="text-xs text-muted-foreground italic border-l border-[var(--ara-hairline-hi)] pl-2.5">
                            “{record.evidenceQuote}”
                          </p>
                        )}
                        {record.momentIds && record.momentIds.length > 0 && (
                          <p className="text-[11px] font-mono-meta text-muted-foreground">
                            Linked moments: {record.momentIds.join(", ")}
                          </p>
                        )}

                        {diff.conflictReasons.length > 0 && (
                          <div className="rounded border border-[var(--ara-recording)]/40 bg-[var(--ara-recording)]/10 p-2 space-y-1">
                            {diff.conflictReasons.map((reason, i) => (
                              <p
                                key={i}
                                className="text-[11px] text-[var(--ara-recording)] flex items-start gap-1.5"
                              >
                                <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                                <span>{reason}</span>
                              </p>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] font-mono-meta text-[var(--ara-ink-muted)]">
                            {record.source ? `via ${record.source}` : "staged proposal"}
                            {record.basedOnRevision !== undefined
                              ? ` · base REV ${record.basedOnRevision}`
                              : ""}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onReject([record.pendingId])}
                              className="text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              disabled={busy || isMissingRejectReason}
                              onClick={() => void onApprove([record.pendingId])}
                              className="text-[11px] font-medium text-foreground hover:opacity-80 disabled:opacity-40 transition-opacity"
                            >
                              Approve
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
