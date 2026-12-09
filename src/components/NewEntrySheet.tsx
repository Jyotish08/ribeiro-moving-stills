import { useEffect, useRef, useState } from "react";
import { Hash, ImagePlus, Link2, Mic, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { VoiceCapsuleRecorder } from "@/components/VoiceCapsuleRecorder";
import type { RecordedTake } from "@/components/VoiceRecorder";
import type { Artwork, MediaPreview } from "@/data/artworks";
import { addArtwork, type NewArtworkInput } from "@/data/artworkStore";
import { detectVisualMediaKind, normalizeLiveUrl, storeImageFile, storeVideoWithPoster, useResolvedMediaUrl } from "@/lib/media";
import { ARTIFACT_DOMAINS, type ArtifactDomain } from "@/types/artifact";

interface NewEntrySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (id: string) => void;
  initialStatus?: "piece" | "spark";
  parent?: Artwork;
}

const tags: { id: ArtifactDomain; label: string }[] = [
  { id: "CODE_BUILD", label: "Build" },
  { id: "VISUAL", label: "Visual" },
  { id: "WRITING", label: "Writing" },
  { id: "AUDIO_MUSIC", label: "Sound" },
  { id: "SPARK", label: "Spark" },
];

export function NewEntrySheet({ open, onOpenChange, onCreated, initialStatus = "piece", parent }: NewEntrySheetProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [thought, setThought] = useState("");
  const [tag, setTag] = useState<ArtifactDomain>(initialStatus === "spark" ? "SPARK" : "CODE_BUILD");
  const [media, setMedia] = useState<MediaPreview | null>(null);
  const [mediaName, setMediaName] = useState("");
  const [liveUrl, setLiveUrl] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useResolvedMediaUrl(media ? (media.kind === "image" ? media.src : media.poster) : null);

  useEffect(() => {
    if (open) window.setTimeout(() => titleRef.current?.focus(), 100);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const reset = () => {
    setTitle("");
    setThought("");
    setTag(initialStatus === "spark" ? "SPARK" : "CODE_BUILD");
    setMedia(null);
    setMediaName("");
    setLiveUrl("");
    setVoiceOpen(false);
    setTake(null);
    setError(null);
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const kind = await detectVisualMediaKind(file);
      if (kind === "image") {
        setMedia({ kind: "image", src: await storeImageFile(file), alt: file.name });
      } else {
        const stored = await storeVideoWithPoster(file);
        setMedia({ kind: "video", src: stored.src, poster: stored.poster, alt: file.name });
      }
      setMediaName(file.name);
      if (tag === "CODE_BUILD") setTag("VISUAL");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if ((!title.trim() && !take) || busy) return;
    const normalizedUrl = liveUrl.trim() ? normalizeLiveUrl(liveUrl) : null;
    if (liveUrl.trim() && !normalizedUrl) {
      setError("That link doesn’t look complete yet.");
      return;
    }
    const meta = ARTIFACT_DOMAINS[tag];
    const status = tag === "SPARK" ? "spark" : "piece";
    const now = new Date().toISOString();
    const fallback: MediaPreview = { kind: "image", src: "/placeholder.svg", alt: `${title || "Untitled"} without visual media` };
    const input: NewArtworkInput & { domain?: ArtifactDomain; hasVisualCover?: boolean } = {
      status,
      domain: tag,
      hasVisualCover: Boolean(media),
      ...(parent ? { parentId: parent.id, branchNote: thought.trim() || undefined } : {}),
      title: title.trim(),
      eraLabel: parent?.eraLabel || "Current Chapter",
      emotionTag: parent?.emotionTag || "Present",
      initialDriveNote: thought.trim() || "Captured in the moment.",
      medium: meta.legacyMedium,
      mediaPreview: media || fallback,
      ...(normalizedUrl ? { liveUrl: normalizedUrl } : {}),
      audioUrl: take?.audioUrl ?? null,
      audioMeta: take
        ? { durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Browser recording" }
        : { durationSeconds: 0, recordedAt: now, missingReason: "No voice note was added." },
    };
    setBusy(true);
    setError(null);
    try {
      const created = await addArtwork(input);
      reset();
      onOpenChange(false);
      onCreated?.(created.id);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (!next) reset();
      onOpenChange(next);
    }}>
      <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto border-white/[0.08] bg-[#0D0E12] px-0 pb-0 pt-0 text-foreground">
        <div className="mx-auto max-w-4xl px-5 pb-28 pt-8 sm:px-8 sm:pt-10">
          <SheetHeader className="mb-8 text-left">
            <SheetTitle className="text-2xl font-medium tracking-[-0.035em]">{parent ? "Branch this piece" : "Add a piece"}</SheetTitle>
            <SheetDescription className="text-muted-foreground">
              {parent ? `A new direction from ${parent.title}.` : "A title, a thought, and whatever you want to keep with it."}
            </SheetDescription>
          </SheetHeader>

          <div
            className="group relative min-h-32 border-y border-dashed border-white/10 py-6"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file) pickFile(file);
              else setLiveUrl((event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain")).trim());
            }}
          >
            {media ? (
              <div className="flex items-center gap-4">
                <img src={preview} alt="" className="h-20 w-28 object-cover" />
                <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{mediaName}</span>
                <button type="button" onClick={() => {
                  setMedia(null);
                  setMediaName("");
                }} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-white/[0.05] hover:text-foreground" aria-label="Remove media">
                  <X size={15} aria-hidden />
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm text-foreground">Drop an image or video here</p>
                  <p className="mt-1 text-xs text-muted-foreground">Optional — paste a live link instead if the work lives on the web.</p>
                </div>
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm text-muted-foreground hover:text-foreground">
                  <ImagePlus size={14} aria-hidden /> Choose media
                </button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*,video/*" className="sr-only" onChange={(event) => {
              pickFile(event.target.files?.[0]);
              event.target.value = "";
            }} />
          </div>

          <div className="mt-8 space-y-5">
            <input
              ref={titleRef}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Untitled piece"
              className="w-full bg-transparent text-[clamp(2rem,5vw,4.5rem)] font-medium tracking-[-0.055em] text-foreground outline-none placeholder:text-white/18"
            />
            <textarea
              value={thought}
              onChange={(event) => setThought(event.target.value)}
              rows={3}
              placeholder="What did you make or realize?"
              className="w-full resize-none bg-transparent text-lg leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
            />
            <div className="flex items-center gap-2 border-b border-white/[0.08] pb-5">
              <Link2 size={14} className="text-muted-foreground" aria-hidden />
              <input value={liveUrl} onChange={(event) => setLiveUrl(event.target.value)} placeholder="Paste a live embed URL (optional)" className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
            </div>
          </div>

          {voiceOpen && (
            <div className="mt-6 border-t border-white/[0.08] pt-5">
              <VoiceCapsuleRecorder take={take} onTakeChange={setTake} compact />
            </div>
          )}

          {error && <p className="mt-5 text-sm text-foreground/75">{error}</p>}
        </div>

        <div className="sticky bottom-0 border-t border-white/[0.08] bg-[#0D0E12]/95 px-5 py-4 backdrop-blur-xl sm:px-8">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2">
            <button type="button" onClick={() => setVoiceOpen((value) => !value)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm ${voiceOpen || take ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground"}`}>
              <Mic size={14} aria-hidden /> Add Voice
            </button>
            <div className="relative">
              <Hash size={14} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <select value={tag} onChange={(event) => setTag(event.target.value as ArtifactDomain)} className="appearance-none rounded-full bg-transparent py-2 pl-9 pr-4 text-sm text-muted-foreground outline-none hover:bg-white/[0.05] hover:text-foreground">
                {tags.map((item) => <option key={item.id} value={item.id} className="bg-[#14161D]">{item.label}</option>)}
              </select>
            </div>
            <button type="button" onClick={save} disabled={busy || (!title.trim() && !take)} className="ml-auto rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-30">
              {busy ? "Saving…" : "Save Piece ⌘↵"}
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
