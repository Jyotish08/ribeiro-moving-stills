import { useRef, useState } from "react";
import { Download, Upload, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ExportService,
  type ExportedWorkspaceBundle,
  type ImportedCapsuleReview,
} from "@/services/ExportService";
import type { MemoryRepository } from "@/storage/MemoryRepository";
import { toast } from "sonner";

interface PortableTransferProps {
  repo: MemoryRepository;
  contextId: string;
  contextName: string;
  onImported: () => Promise<void>;
  onBackupStateChange?: (status: "requested" | "written" | "verified_restore") => void;
}

/**
 * "Take this with me": single-Space portable capsule export/import via Files
 * or Web Share API. Importing an older or diverged copy surfaces a calm
 * "New since your last copy" review instead of silently overwriting.
 */
export function PortableTransfer({
  repo,
  contextId,
  contextName,
  onImported,
  onBackupStateChange,
}: PortableTransferProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingBundle, setPendingBundle] = useState<ExportedWorkspaceBundle | null>(null);
  const [review, setReview] = useState<ImportedCapsuleReview | null>(null);

  const handleExport = async () => {
    setBusy(true);
    onBackupStateChange?.("requested");
    try {
      const exporter = new ExportService(repo);
      const bundle = await exporter.exportBundle(contextId);
      const json = JSON.stringify(bundle);
      const filename = `${bundle.state.context.slug}-rev${bundle.state.context.revision}.ara-space.json`;
      const blob = new Blob([json], { type: "application/json" });

      if (navigator.share && navigator.canShare) {
        const file = new File([blob], filename, { type: "application/json" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ title: `${contextName} Space`, files: [file] });
          onBackupStateChange?.("written");
          toast.success("Shared Space capsule.");
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onBackupStateChange?.("written");
      toast.success("Exported Space capsule.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export Space.");
    } finally {
      setBusy(false);
    }
  };

  const handleFilePicked = async (file: File) => {
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ExportedWorkspaceBundle;
      if (parsed?.schemaVersion !== 2 || !parsed.state?.context?.id) {
        throw new Error("This file is not a valid ARA Space capsule.");
      }
      const exporter = new ExportService(repo);
      const inspected = await exporter.inspectImportedBundle(parsed);
      setPendingBundle(parsed);
      setReview(inspected);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read capsule file.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBundle) return;
    setBusy(true);
    try {
      const exporter = new ExportService(repo);
      await exporter.restoreBundle(pendingBundle);
      setPendingBundle(null);
      setReview(null);
      onBackupStateChange?.("verified_restore");
      await onImported();
      toast.success("Space capsule verified and imported.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import paused to protect local history.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium text-foreground">Take this with me</h3>
          <p className="text-[11px] text-muted-foreground">
            Export or import “{contextName}” with originals, decisions, lineage, and revision history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleExport()}
            className="h-8 text-xs border-[var(--ara-hairline)]"
          >
            <Download size={13} className="mr-1.5" />
            Export Space
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="h-8 text-xs border-[var(--ara-hairline)]"
          >
            <Upload size={13} className="mr-1.5" />
            Import Space
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFilePicked(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {review && (
        <div className="rounded border border-[var(--ara-hairline-hi)] bg-background p-3 space-y-2">
          <p className="font-medium text-foreground">
            New since your last copy: {review.contextName} (imported rev {review.importedRevision} · local rev {review.localRevision})
          </p>
          <p className="text-[11px] text-muted-foreground">
            Status: {review.status.replace(/_/g, " ")} · {review.newCommitCount} new commit(s), {review.newMomentIds.length} new item(s), {review.newDecisionIds.length} new decision(s)
          </p>
          {review.warning && (
            <p className="text-[11px] text-[var(--ara-recording)] inline-flex items-start gap-1">
              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
              <span>{review.warning}</span>
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPendingBundle(null);
                setReview(null);
              }}
              className="h-7 text-[11px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || review.status === "diverged"}
              onClick={() => void handleConfirmImport()}
              className="h-7 text-[11px]"
            >
              {review.status === "incoming_older" || review.status === "up_to_date"
                ? "Keep local copy"
                : "Apply update"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
