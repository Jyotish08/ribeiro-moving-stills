import { useRef, useState } from "react";
import { FilePlus2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DroppedItemInput } from "@/services/ImportService";

interface DropzoneProps {
  busy?: boolean;
  onImport: (items: DroppedItemInput[]) => Promise<void>;
}

export function Dropzone({ busy = false, onImport }: DropzoneProps) {
  const [dragging, setDragging] = useState(false);
  const [noteText, setNoteText] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const items: DroppedItemInput[] = Array.from(fileList).map((file) => ({ file }));
    await onImport(items);
  };

  const handleAddNote = async () => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setNoteText("");
    await onImport([{ text: trimmed }]);
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-lg border border-dashed p-8 md:p-12 text-center transition-colors bg-[var(--ara-surface)]",
          dragging
            ? "border-foreground bg-[var(--ara-surface-hover)]"
            : "border-[var(--ara-hairline-hi)]",
        )}
      >
        <Upload size={22} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
        <h2 className="text-lg font-medium tracking-[-0.02em] text-foreground">
          What are you working with?
        </h2>
        <p className="text-xs text-muted-foreground mt-1.5 max-w-md mx-auto">
          Drop files, photos, audio, or notes here. No account, no setup, and no AI required — duplicates and possible versions are flagged automatically without merging.
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="text-xs h-8"
          >
            <FilePlus2 size={13} className="mr-1.5" />
            Add files
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-3 flex flex-col sm:flex-row gap-2">
        <textarea
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          rows={1}
          placeholder="Or paste a note, brief, or instruction…"
          className="flex-1 bg-background border border-[var(--ara-hairline)] rounded px-3 py-1.5 text-xs text-foreground resize-none"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !noteText.trim()}
          onClick={() => void handleAddNote()}
          className="text-xs h-8 border-[var(--ara-hairline)]"
        >
          Paste & keep
        </Button>
      </div>
    </div>
  );
}
