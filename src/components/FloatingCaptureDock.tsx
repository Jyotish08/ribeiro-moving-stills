import { useEffect, useState } from "react";
import { Mic, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { VoiceCapsuleRecorder } from "@/components/VoiceCapsuleRecorder";
import type { RecordedTake } from "@/components/VoiceRecorder";
import { addArtwork } from "@/data/artworkStore";
import { buildSparkInput } from "@/lib/capture";

interface FloatingCaptureDockProps {
  onAddPiece: () => void;
}

export function FloatingCaptureDock({ onAddPiece }: FloatingCaptureDockProps) {
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable='true']")) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        setVoiceOpen(true);
      }
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        onAddPiece();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onAddPiece]);

  const cancel = () => {
    setVoiceOpen(false);
    setTake(null);
  };

  const save = async () => {
    if (!take || saving) return;
    setSaving(true);
    try {
      await addArtwork(buildSparkInput({ title: "", drive: "", take, media: null, liveUrl: null }));
      toast.success("Voice spark saved");
      cancel();
    } catch (error) {
      toast.error("Couldn’t save voice spark", { description: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      <div className={`ara-dock rounded-[28px] border border-white/10 bg-[#14161D]/88 shadow-2xl shadow-black/50 backdrop-blur-2xl ${voiceOpen ? "w-full max-w-xl p-4" : "p-1.5"}`}>
        {voiceOpen ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Voice Spark</p>
                <p className="font-mono text-[10px] text-muted-foreground">Say it before it disappears · 20 sec</p>
              </div>
              <button type="button" onClick={cancel} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" aria-label="Cancel voice spark">
                <X size={15} aria-hidden />
              </button>
            </div>
            <VoiceCapsuleRecorder take={take} onTakeChange={setTake} compact />
            {take && (
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={cancel} className="rounded-full px-4 py-2 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
                <button type="button" onClick={save} disabled={saving} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-foreground disabled:opacity-50">
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center">
            <button type="button" onClick={() => setVoiceOpen(true)} className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-white/[0.06]">
              <Mic size={15} aria-hidden /> Voice Spark <kbd className="font-mono text-[10px] text-muted-foreground">S</kbd>
            </button>
            <span className="h-6 w-px bg-white/10" aria-hidden />
            <button type="button" onClick={onAddPiece} className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-sm font-medium text-background transition-transform hover:scale-[1.02]">
              <Plus size={15} aria-hidden /> Add Piece <kbd className="font-mono text-[10px] text-background/55">N</kbd>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
