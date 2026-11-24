import { useState } from "react";
import { Upload, Mic, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { VoiceRecorder, type RecordedTake } from "./VoiceRecorder";
import { MediumBadge } from "./MediumBadge";
import { cn } from "@/lib/utils";
import { formatDuration, type Medium, type MediaPreview } from "@/data/artworks";
import { addArtwork, PRESET_COVERS, presetRef, type PresetCoverId, type NewArtworkInput } from "@/data/artworkStore";
import { MAX_VIDEO_BYTES, blobToDataUrl, imageFileToDataUrl, videoPosterDataUrl } from "@/lib/media";

const MEDIUMS: Medium[] = ["ai-image", "ai-video", "traditional-digital", "web-ui"];

type MediaChoice =
  | { kind: "preset"; id: PresetCoverId }
  | { kind: "image"; src: string; name: string }
  | { kind: "video"; src: string; poster: string; name: string };

interface NewEntrySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (id: string) => void;
}

const fieldCls =
  "w-full bg-transparent border-b border-separator py-2 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent transition-colors";

export function NewEntrySheet({ open, onOpenChange, onCreated }: NewEntrySheetProps) {
  const [title, setTitle] = useState("");
  const [medium, setMedium] = useState<Medium>("ai-image");
  const [eraLabel, setEraLabel] = useState("");
  const [emotionTag, setEmotionTag] = useState("");
  const [drive, setDrive] = useState("");
  const [media, setMedia] = useState<MediaChoice>({ kind: "preset", id: "digital-cat" });
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [recorderOpen, setRecorderOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setTitle("");
    setMedium("ai-image");
    setEraLabel("");
    setEmotionTag("");
    setDrive("");
    setMedia({ kind: "preset", id: "digital-cat" });
    setMediaError(null);
    setTake(null);
    setRecorderOpen(true);
    setError(null);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setMediaError(null);
    setMediaBusy(true);
    try {
      if (file.type.startsWith("image/")) {
        setMedia({ kind: "image", src: await imageFileToDataUrl(file), name: file.name });
      } else if (file.type.startsWith("video/")) {
        if (file.size > MAX_VIDEO_BYTES) {
          throw new Error(`Videos need to be under ${(MAX_VIDEO_BYTES / 1024 / 1024).toFixed(1)} MB to save in the browser. Try a shorter clip or pick a cover below.`);
        }
        const [src, poster] = await Promise.all([blobToDataUrl(file), videoPosterDataUrl(file)]);
        setMedia({ kind: "video", src, poster, name: file.name });
      } else {
        throw new Error("Please choose an image or a video file.");
      }
    } catch (e) {
      setMediaError((e as Error).message);
    } finally {
      setMediaBusy(false);
    }
  };

  const canSubmit = title.trim() && eraLabel.trim() && emotionTag.trim() && drive.trim() && !mediaBusy;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const alt = `${title.trim()} — ${medium.replace("-", " ")} piece`;
    const mediaPreview: MediaPreview =
      media.kind === "preset"
        ? { kind: "image", src: presetRef(media.id), alt }
        : media.kind === "image"
          ? { kind: "image", src: media.src, alt }
          : { kind: "video", src: media.src, poster: media.poster, alt };
    const now = new Date().toISOString();
    const input: NewArtworkInput = {
      title: title.trim(),
      medium,
      eraLabel: eraLabel.trim(),
      emotionTag: emotionTag.trim(),
      initialDriveNote: drive.trim(),
      audioUrl: take?.audioUrl ?? null,
      audioMeta: take
        ? { durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Browser recording" }
        : { durationSeconds: 0, recordedAt: now, missingReason: "No memo was recorded when this entry was added." },
      mediaPreview,
    };
    try {
      const created = addArtwork(input);
      reset();
      onOpenChange(false);
      onCreated?.(created.id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const previewSrc = media.kind === "preset" ? PRESET_COVERS[media.id].src : media.kind === "image" ? media.src : media.poster;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto border-separator p-6 md:p-10">
        <SheetHeader className="text-left space-y-3 mb-8">
          <p className="text-label">New entry</p>
          <SheetTitle className="font-display text-3xl md:text-4xl font-bold tracking-tight">Add a piece</SheetTitle>
          <SheetDescription>Saved in this browser. Record the memo now, while the feeling is still fresh.</SheetDescription>
        </SheetHeader>

        <form onSubmit={submit} className="space-y-8">
          <Field label="Title" htmlFor="ne-title">
            <input id="ne-title" className={fieldCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled (for now)" required />
          </Field>

          <fieldset className="space-y-3">
            <legend className="text-label mb-3">Medium</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Medium">
              {MEDIUMS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={medium === m}
                  onClick={() => setMedium(m)}
                  className={cn(
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    medium === m ? "text-accent-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <MediumBadge medium={m} variant={medium === m ? "solid" : "outline"} />
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
            <Field label="Era" htmlFor="ne-era">
              <input id="ne-era" className={fieldCls} value={eraLabel} onChange={(e) => setEraLabel(e.target.value)} placeholder="e.g. Winter Reset" required />
            </Field>
            <Field label="Feeling" htmlFor="ne-emotion">
              <input id="ne-emotion" className={fieldCls} value={emotionTag} onChange={(e) => setEmotionTag(e.target.value)} placeholder="One word" required />
            </Field>
          </div>

          <Field label="Initial drive" htmlFor="ne-drive">
            <textarea
              id="ne-drive"
              rows={3}
              className={cn(fieldCls, "font-serif text-xl leading-snug resize-none")}
              value={drive}
              onChange={(e) => setDrive(e.target.value)}
              placeholder="What made you start this, in your own words?"
              required
            />
          </Field>

          <div className="space-y-3">
            <p className="text-label">The work</p>
            <div className="flex gap-4 items-start">
              <div className="w-24 aspect-[3/4] shrink-0 overflow-hidden bg-muted">
                <img src={previewSrc} alt="" className="w-full h-full object-cover" />
              </div>
              <div className="space-y-3 min-w-0">
                <label className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-foreground hover-highlight cursor-pointer focus-within:ring-2 focus-within:ring-ring">
                  <Upload size={14} aria-hidden />
                  {mediaBusy ? "Preparing…" : "Upload image or video"}
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="sr-only"
                    onChange={(e) => {
                      handleFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {media.kind !== "preset" && (
                  <p className="text-sm text-muted-foreground truncate flex items-center gap-2">
                    {media.name}
                    <button type="button" aria-label="Remove file" onClick={() => setMedia({ kind: "preset", id: "digital-cat" })} className="hover-highlight">
                      <X size={14} />
                    </button>
                  </p>
                )}
                <p className="text-xs text-muted-foreground">Images are resized automatically. Videos up to 2.5 MB.</p>
                {mediaError && <p className="text-sm text-destructive">{mediaError}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2" aria-label="Or pick a cover">
              {(Object.keys(PRESET_COVERS) as PresetCoverId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setMedia({ kind: "preset", id: pid })}
                  aria-label={`Use cover: ${PRESET_COVERS[pid].label}`}
                  aria-pressed={media.kind === "preset" && media.id === pid}
                  className={cn(
                    "w-12 h-16 overflow-hidden border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    media.kind === "preset" && media.id === pid ? "border-accent" : "border-transparent opacity-60 hover:opacity-100",
                  )}
                >
                  <img src={PRESET_COVERS[pid].src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-label">Recorded when made</p>
            {take && !recorderOpen ? (
              <div className="flex flex-wrap items-center justify-between gap-4 border border-separator p-5">
                <p className="flex items-center gap-2 text-sm">
                  <Mic size={14} className="text-accent" aria-hidden /> Memo ready · {formatDuration(take.durationSeconds)}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTake(null);
                    setRecorderOpen(true);
                  }}
                  className="text-xs uppercase tracking-widest hover-highlight"
                >
                  Record again
                </button>
              </div>
            ) : (
              <VoiceRecorder
                onConfirm={(t) => {
                  setTake(t);
                  setRecorderOpen(false);
                }}
              />
            )}
            {!take && <p className="text-xs text-muted-foreground">Optional — you can also add it later from the piece's page.</p>}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex items-center gap-6 border-t border-separator pt-8">
            <button
              type="submit"
              disabled={!canSubmit}
              className="bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest transition-opacity disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Add to portfolio
            </button>
            <button type="button" onClick={() => onOpenChange(false)} className="text-xs uppercase tracking-widest text-muted-foreground hover-highlight">
              Cancel
            </button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-label">
        {label}
      </label>
      {children}
    </div>
  );
}
