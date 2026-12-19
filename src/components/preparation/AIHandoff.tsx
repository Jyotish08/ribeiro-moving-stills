import { useMemo, useState } from "react";
import { Copy, Eye, Plus, Share2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContextBundleService } from "@/services/ContextBundleService";
import type { DeliveryReceiptV3 } from "@/domain/deliveryReceipt";
import type { LedgerState, WorkspaceState } from "@/domain/types";
import { toast } from "sonner";

interface AIHandoffProps {
  state: WorkspaceState;
  onQuickSaveDecision?: (state: LedgerState, text: string) => Promise<void>;
  onReceiptCreated?: (receipt: DeliveryReceiptV3) => void;
}

/**
 * Calm "Use this with AI" handoff card for ordinary users.
 * Zero terminals, tunnels, or raw JSON exposed by default.
 */
export function AIHandoff({
  state,
  onQuickSaveDecision,
  onReceiptCreated,
}: AIHandoffProps) {
  const [includeCurrentInfo, setIncludeCurrentInfo] = useState(true);
  const [includeDecisions, setIncludeDecisions] = useState(true);
  const [includeRejections, setIncludeRejections] = useState(true);
  const [includeEvidence, setIncludeEvidence] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [learnedText, setLearnedText] = useState("");
  const [saving, setSaving] = useState(false);

  const bundleService = useMemo(() => new ContextBundleService(), []);
  const compiled = useMemo(
    () =>
      bundleService.compile(state, {
        scope: "ai",
        recipientKind: "ai_copy",
        includeCurrentInfo,
        includeDecisions,
        includeRejections,
        includeSelectedEvidence: includeEvidence,
      }),
    [
      bundleService,
      state,
      includeCurrentInfo,
      includeDecisions,
      includeRejections,
      includeEvidence,
    ],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(compiled.markdown);
      onReceiptCreated?.(compiled.receipt);
      toast.success("Copied context for AI.");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const handleShareFile = async () => {
    const filename = `${state.context.slug}-for-ai-rev${state.context.revision}.md`;
    const blob = new Blob([compiled.markdown], { type: "text/markdown" });
    onReceiptCreated?.(compiled.receipt);

    if (navigator.share && navigator.canShare) {
      const file = new File([blob], filename, { type: "text/markdown" });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ title: `${state.context.name} for AI`, files: [file] });
          return;
        } catch {
          // Fall back to download
        }
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded handoff file.");
  };

  const saveLearned = async (kind: LedgerState) => {
    if (!learnedText.trim() || !onQuickSaveDecision) return;
    setSaving(true);
    try {
      await onQuickSaveDecision(kind, learnedText.trim());
      setLearnedText("");
      toast.success(
        kind === "confirmed"
          ? "Saved decision."
          : kind === "exploring"
            ? "Saved as suggestion."
            : "Added as feedback.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Sparkles size={13} aria-hidden />
            Use this with AI
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Copy or share only what you choose into ChatGPT, Claude, or Gemini.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" onClick={() => void handleCopy()} className="h-8 text-xs">
            <Copy size={12} className="mr-1.5" />
            Copy for AI
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleShareFile()}
            className="h-8 text-xs border-[var(--ara-hairline)]"
          >
            <Share2 size={12} className="mr-1.5" />
            Share as file
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="flex items-center gap-2 rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeCurrentInfo}
            onChange={(e) => setIncludeCurrentInfo(e.target.checked)}
            className="accent-foreground"
          />
          <span className="text-foreground">Current information</span>
        </label>
        <label className="flex items-center gap-2 rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeDecisions}
            onChange={(e) => setIncludeDecisions(e.target.checked)}
            className="accent-foreground"
          />
          <span className="text-foreground">Important decisions</span>
        </label>
        <label className="flex items-center gap-2 rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeRejections}
            onChange={(e) => setIncludeRejections(e.target.checked)}
            className="accent-foreground"
          />
          <span className="text-foreground">Previous corrections</span>
        </label>
        <label className="flex items-center gap-2 rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeEvidence}
            onChange={(e) => setIncludeEvidence(e.target.checked)}
            className="accent-foreground"
          />
          <span className="text-foreground">Selected supporting excerpts</span>
        </label>
      </div>

      {compiled.blockedRequiredWarning && (
        <p className="text-[11px] text-[var(--ara-recording)]">
          {compiled.blockedRequiredWarning}
        </p>
      )}

      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <button
          type="button"
          onClick={() => setShowPreview((v) => !v)}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          <Eye size={12} aria-hidden />
          {showPreview ? "Hide what's included" : "Review what's included"}
        </button>
        <span className="font-mono-meta">
          ~{compiled.estimatedTokens} tok
          {compiled.excludedPrivateEntryIds.length > 0
            ? ` · ${compiled.excludedPrivateEntryIds.length} private withheld`
            : ""}
        </span>
      </div>

      {showPreview && (
        <pre className="rounded border border-[var(--ara-hairline)] bg-background p-3 text-[11px] font-mono-meta whitespace-pre-wrap max-h-56 overflow-y-auto text-foreground/90">
          {compiled.markdown}
        </pre>
      )}

      {onQuickSaveDecision && (
        <div className="pt-3 border-t border-[var(--ara-hairline)] space-y-2">
          <label className="font-medium text-foreground inline-flex items-center gap-1">
            <Plus size={12} aria-hidden />
            Add something I learned
          </label>
          <textarea
            value={learnedText}
            onChange={(e) => setLearnedText(e.target.value)}
            rows={2}
            placeholder="Paste a decision, suggestion, or feedback from your AI chat…"
            className="w-full rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-1.5 text-xs text-foreground resize-none"
          />
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              disabled={saving || !learnedText.trim()}
              onClick={() => void saveLearned("confirmed")}
              className="h-7 text-[11px]"
            >
              Keep this decision
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || !learnedText.trim()}
              onClick={() => void saveLearned("exploring")}
              className="h-7 text-[11px] border-[var(--ara-hairline)]"
            >
              Save as suggestion
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || !learnedText.trim()}
              onClick={() => void saveLearned("evidence")}
              className="h-7 text-[11px] border-[var(--ara-hairline)]"
            >
              Add as feedback
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
