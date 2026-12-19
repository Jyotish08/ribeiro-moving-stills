import { useState } from "react";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TextSelectionProps {
  text: string;
  sourceRevision?: number;
  onKeepPart: (selection: {
    startOffset: number;
    endOffset: number;
    excerpt: string;
    label?: string;
  }) => Promise<void> | void;
}

/**
 * Allows highlighting any passage of a text Moment and pinning it as a
 * reusable `text_range` selection bound to its exact content hash / revision.
 */
export function TextSelection({
  text,
  sourceRevision,
  onKeepPart,
}: TextSelectionProps) {
  const [range, setRange] = useState<{ start: number; end: number; excerpt: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const handleMouseUp = () => {
    const sel = window.getSelection();
    const raw = sel?.toString().trim();
    if (!raw || raw.length < 3) return;
    const start = text.indexOf(raw);
    if (start === -1) return;
    setRange({
      start,
      end: start + raw.length,
      excerpt: raw,
    });
  };

  const handleKeep = async () => {
    if (!range) return;
    setSaving(true);
    try {
      await onKeepPart({
        startOffset: range.start,
        endOffset: range.end,
        excerpt: range.excerpt,
        label: range.excerpt.slice(0, 42),
      });
      setRange(null);
      window.getSelection()?.removeAllRanges();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        onMouseUp={handleMouseUp}
        onKeyUp={handleMouseUp}
        className="rounded border border-[var(--ara-hairline)] bg-background p-4 text-sm text-foreground whitespace-pre-wrap leading-relaxed selection:bg-foreground selection:text-background"
      >
        {text}
      </div>

      {range ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--ara-hairline-hi)] bg-[var(--ara-surface)] px-3 py-2 text-xs">
          <div className="min-w-0 flex-1">
            <p className="text-foreground truncate">“{range.excerpt}”</p>
            <p className="text-[10px] font-mono-meta text-muted-foreground">
              chars {range.start}–{range.end}
              {sourceRevision !== undefined ? ` · rev ${sourceRevision}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRange(null)}
              className="h-7 text-[11px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleKeep()}
              className="h-7 text-[11px]"
            >
              <Bookmark size={11} className="mr-1" />
              Keep this part
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-[var(--ara-ink-muted)]">
          Highlight a passage above to save it as a reusable part.
        </p>
      )}
    </div>
  );
}
