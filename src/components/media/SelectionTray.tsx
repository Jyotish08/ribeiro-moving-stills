import { Copy, Layers, Play, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MaterialSelection } from "@/domain/types";
import { toast } from "sonner";

interface SelectionTrayProps {
  selections: MaterialSelection[];
  onPlayQueue?: (selections: MaterialSelection[]) => void;
  onBundleToPrepare?: (selections: MaterialSelection[]) => void;
  onCreateDerivedMoment?: (parentMomentIds: string[]) => void;
}

/**
 * Compact tray listing saved reusable fragments with replay, copy,
 * bundle into handoff, and create multi-parent Moment actions.
 */
export function SelectionTray({
  selections,
  onPlayQueue,
  onBundleToPrepare,
  onCreateDerivedMoment,
}: SelectionTrayProps) {
  if (selections.length === 0) return null;

  const uniqueParentIds = Array.from(new Set(selections.map((s) => s.momentId)));
  const playable = selections.filter(
    (s) =>
      s.anchor.kind === "audio_range" ||
      s.anchor.kind === "time_range" ||
      s.anchor.kind === "video_range",
  );

  const handleCopyAll = async () => {
    const text = selections
      .map((s) => `- [${s.anchor.kind}] ${s.label || "Part"}${s.excerpt ? `: "${s.excerpt}"` : ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied saved parts.");
    } catch {
      toast.error("Could not copy saved parts.");
    }
  };

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground">
          Saved parts ({selections.length})
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {playable.length > 0 && onPlayQueue && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPlayQueue(playable)}
              className="h-7 text-[11px] border-[var(--ara-hairline)]"
            >
              <Play size={11} className="mr-1" />
              Play all
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopyAll()}
            className="h-7 text-[11px] border-[var(--ara-hairline)]"
          >
            <Copy size={11} className="mr-1" />
            Copy
          </Button>
          {onBundleToPrepare && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onBundleToPrepare(selections)}
              className="h-7 text-[11px] border-[var(--ara-hairline)]"
            >
              <Sparkles size={11} className="mr-1" />
              Bundle in Prepare
            </Button>
          )}
          {onCreateDerivedMoment && uniqueParentIds.length >= 1 && (
            <Button
              type="button"
              size="sm"
              onClick={() => onCreateDerivedMoment(uniqueParentIds)}
              className="h-7 text-[11px]"
            >
              <Layers size={11} className="mr-1" />
              Combine ({uniqueParentIds.length})
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {selections.map((s) => (
          <div
            key={s.id}
            className="rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-1.5 text-[11px] max-w-[260px]"
          >
            <p className="font-medium text-foreground truncate">
              {s.label || s.anchor.kind}
            </p>
            {s.excerpt && (
              <p className="text-muted-foreground truncate mt-0.5">“{s.excerpt}”</p>
            )}
            <p className="text-[10px] font-mono-meta text-[var(--ara-ink-muted)] mt-0.5">
              {s.anchor.kind}
              {s.sourceRevision !== undefined ? ` · rev ${s.sourceRevision}` : ""}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
