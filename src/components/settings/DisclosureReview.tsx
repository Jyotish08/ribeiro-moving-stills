import { Shield } from "lucide-react";
import { DEFAULT_DISCLOSURE_POLICIES } from "@/domain/disclosure";
import type { DeliveryReceiptV3 } from "@/domain/deliveryReceipt";

interface DisclosureReviewProps {
  receipts: DeliveryReceiptV3[];
}

/**
 * Inspect human vs. AI disclosure policies and immutable prior delivery receipts.
 */
export function DisclosureReview({ receipts }: DisclosureReviewProps) {
  const scopes = [
    DEFAULT_DISCLOSURE_POLICIES.human_share,
    DEFAULT_DISCLOSURE_POLICIES.ai,
  ];

  return (
    <section className="rounded border border-[var(--ara-hairline)] bg-background p-3.5 space-y-3 text-xs">
      <h4 className="inline-flex items-center gap-1.5 font-medium text-foreground">
        <Shield size={12} aria-hidden />
        Disclosure rules & receipts
      </h4>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
        {scopes.map((p) => (
          <div
            key={p.scope}
            className="rounded border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-2.5 space-y-0.5"
          >
            <p className="font-medium text-foreground capitalize">
              {p.scope.replace(/_/g, " ")}
            </p>
            <p className="text-muted-foreground">
              Private: {p.allowPrivate ? "allowed" : "blocked"} · Attachments:{" "}
              {p.allowFileAttachments ? "allowed" : "reference only"}
            </p>
          </div>
        ))}
      </div>

      {receipts.length > 0 ? (
        <div className="space-y-1.5 pt-1 border-t border-[var(--ara-hairline)]">
          <p className="text-[11px] font-medium text-foreground">
            Recent delivery receipts ({receipts.length})
          </p>
          {receipts.slice(0, 5).map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground"
            >
              <span>
                {r.recipientKind.replace(/_/g, " ")} · rev {r.revision}
                {r.isDelta ? " (delta)" : ""}
              </span>
              <span className="font-mono-meta">
                {r.includedEntryIds.length} sent
                {r.excludedPrivateEntryIds.length > 0
                  ? ` · ${r.excludedPrivateEntryIds.length} private withheld`
                  : ""}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          No delivery receipts recorded in this session yet.
        </p>
      )}
    </section>
  );
}
