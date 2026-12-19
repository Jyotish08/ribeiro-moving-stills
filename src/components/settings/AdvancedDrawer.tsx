import { useState } from "react";
import { FolderDown, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AIConnections } from "@/components/settings/AIConnections";
import { DisclosureReview } from "@/components/settings/DisclosureReview";
import { ProposalReview } from "@/components/review/ProposalReview";
import type { DeliveryReceiptV3 } from "@/domain/deliveryReceipt";
import type { AssessedProposal } from "@/services/ProposalService";
import { PortableSnapshotService } from "@/services/PortableSnapshotService";
import type { MemoryRepository } from "@/storage/MemoryRepository";
import { toast } from "sonner";

interface AdvancedDrawerProps {
  repo?: MemoryRepository | null;
  contextId: string;
  contextSlug: string;
  receipts: DeliveryReceiptV3[];
  proposals: AssessedProposal[];
  onApproveProposal: (proposalId: string, editedText?: string) => Promise<void>;
  onDismissProposal: (proposalId: string) => Promise<void>;
}

/**
 * Houses optional power-user features out of the main calm workspace:
 * MCP connector setup, disclosure review & receipts, staged proposal approval,
 * and readable portable snapshot folder export.
 */
export function AdvancedDrawer({
  repo,
  contextId,
  contextSlug,
  receipts,
  proposals,
  onApproveProposal,
  onDismissProposal,
}: AdvancedDrawerProps) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleExportFolder = async () => {
    if (!repo) return;
    setExporting(true);
    try {
      const svc = new PortableSnapshotService(repo);
      const win = window as unknown as {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      };
      if (typeof win.showDirectoryPicker === "function") {
        const handle = await win.showDirectoryPicker();
        const { writtenFiles } = await svc.writeToDirectoryHandle(contextId, handle);
        toast.success(`Wrote ${writtenFiles} readable snapshot file(s) to folder.`);
      } else {
        const files = await svc.buildSnapshotFiles(contextId);
        const blob = new Blob([files.currentMd], { type: "text/markdown" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${contextSlug}-current.md`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Downloaded readable snapshot summary (folder picker not supported on this browser).");
      }
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setOpen((v) => !v)}
          className="h-7 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <Settings2 size={12} className="mr-1" />
          {open ? "Hide Advanced" : "Advanced"}
        </Button>
      </div>

      {open && (
        <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--ara-hairline)]">
            <h3 className="text-xs font-medium text-foreground">
              Advanced settings & connectors
            </h3>
            {repo && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exporting}
                onClick={() => void handleExportFolder()}
                className="h-7 text-[11px] border-[var(--ara-hairline)]"
              >
                <FolderDown size={12} className="mr-1" />
                Export readable folder
              </Button>
            )}
          </div>

          <section className="space-y-2">
            <h4 className="text-xs font-medium text-foreground">
              Pending proposals ({proposals.length})
            </h4>
            <ProposalReview
              proposals={proposals}
              onApprove={onApproveProposal}
              onDismiss={onDismissProposal}
            />
          </section>

          <DisclosureReview receipts={receipts} />
          <AIConnections />
        </div>
      )}
    </div>
  );
}
