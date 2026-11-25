import { useState } from "react";
import { Upload, Mic, X, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { VoiceRecorder, type RecordedTake } from "./VoiceRecorder";
import { MediumBadge } from "./MediumBadge";
import { cn } from "@/lib/utils";
import { formatDuration, type Artwork, type Medium, type MediaPreview } from "@/data/artworks";
import { addArtwork, canCreateEntry, PRESET_COVERS, presetRef, type PresetCoverId, type NewArtworkInput } from "@/data/artworkStore";
import { MAX_VIDEO_BYTES, blobToDataUrl, imageFileToDataUrl, normalizeLiveUrl, videoPosterDataUrl } from "@/lib/media";

const MEDIUMS: Medium[] = ["ai-image", "ai-video", "traditional-digital", "web-ui"];

type MediaChoice =
  | { kind: "preset"; id: PresetCoverId }
  | { kind: "image"; src: string; name: string }
  | { kind: "video"; src: string; poster: string; name: string };

interface NewEntrySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (id: string) => void;
  initialStatus?: "piece" | "spark";
  parent?: Artwork;
}

const fieldCls =
  "w-full bg-transparent border-b border-separator py-2 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent transition-colors";

export function NewEntrySheet({ open, onOpenChange, onCreated, initialStatus = "piece", parent }: NewEntrySheetProps) {
  const [status, setStatus] = useState<"piece" | "spark">(initialStatus);
  const [branchNote, setBranchNote] = useState("");
  const [hasMedia, setHasMedia] = useState(false);
  const isSpark = status === "spark";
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
  const [saving, setSaving] = useState(false);
  const [liveUrl, setLiveUrl] = useState("");
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [recipeModel, setRecipeModel] = useState("");
  const [recipePrompt, setRecipePrompt] = useState("");
  const [recipeWorkflow, setRecipeWorkflow] = useState("");

  const reset = () => {
    setStatus(initialStatus);
    setBranchNote("");
    setHasMedia(false);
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
    setLiveUrl("");
    setRecipeOpen(false);
    setRecipeModel("");
    setRecipePrompt("");
    setRecipeWorkflow("");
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
          throw new Error(`Videos need to be under ${(MAX_VIDEO_BYTES / 1024 / 1024).toFixed(0)} MB to save in the browser. Try a shorter clip or pick a cover below.`);
        }
        const [src, poster] = await Promise.all([blobToDataUrl(file), videoPosterDataUrl(file)]);
        setMedia({ kind: "video", src, poster, name: file.name });
      } else {
        throw new Error("Please choose an image or a video file.");
      }
      setHasMedia(true);
    } catch (e) {
      setMediaError((e as Error).message);
    } finally {
      setMediaBusy(false);
    }
  };

  const normalizedLiveUrl = medium === "web-ui" || isSpark ? normalizeLiveUrl(liveUrl) : null;
  const liveUrlInvalid = (medium === "web-ui" || isSpark) && liveUrl.trim() !== "" && !normalizedLiveUrl;
  const canSubmit = canCreateEntry({ status, title, audioUrl: take?.audioUrl ?? null, eraLabel, emotionTag, initialDriveNote: drive }) && !mediaBusy && !liveUrlInvalid && !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const alt = `${title.trim()} — ${medium.replace("-", " ")} piece`;
    const mediaPreview: MediaPreview =
      isSpark && !hasMedia
        ? { kind: "image", src: "/placeholder.svg", alt: "Spark without a rough image" }
        : media.kind === "preset"
        ? { kind: "image", src: presetRef(media.id), alt }
        : media.kind === "image"
          ? { kind: "image", src: media.src, alt }
          : { kind: "video", src: media.src, poster: media.poster, alt };
    const now = new Date().toISOString();
    const input: NewArtworkInput = {
      status,
      ...(parent ? { parentId: parent.id, branchNote: branchNote.trim() || undefined } : {}),
      title: title.trim(),
      medium,
      eraLabel: eraLabel.trim(),
      emotionTag: emotionTag.trim(),
      initialDriveNote: drive.trim(),
      audioUrl: take?.audioUrl ?? null,
      ...(take?.sealedUntil ? { sealedUntil: take.sealedUntil } : {}),
      audioMeta: take
        ? { durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Browser recording" }
        : { durationSeconds: 0, recordedAt: now, missingReason: "No memo was recorded when this entry was added." },
      mediaPreview,
    };
    if (normalizedLiveUrl) input.liveUrl = normalizedLiveUrl;
    const recipe = { model: recipeModel.trim(), prompt: recipePrompt.trim(), tools: recipeWorkflow.trim() };
    if (recipe.model || recipe.prompt || recipe.tools) {
      input.aiRecipe = Object.fromEntries(Object.entries(recipe).filter(([, v]) => v));
    }
    setSaving(true);
    try {
      const created = await addArtwork(input);
      reset();
      onOpenChange(false);
      onCreated?.(created.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const previewSrc = isSpark && !hasMedia ? "/placeholder.svg" : media.kind === "preset" ? PRESET_COVERS[media.id].src : media.kind === "image" ? media.src : media.poster;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto border-separator p-6 md:p-10">
        <SheetHeader className="text-left space-y-3 mb-8">
          <p className="text-label">New entry</p>
          <SheetTitle className="font-display text-3xl md:text-4xl font-bold tracking-tight">{parent ? "New direction" : isSpark ? "Keep a Spark" : "Add a piece"}</SheetTitle>
          <SheetDescription>Saved in this browser. Record the memo now, while the feeling is still fresh.</SheetDescription>
        </SheetHeader>

        <form onSubmit={submit} className="space-y-8">
          <div className="flex border-b border-separator" role="radiogroup" aria-label="Entry type">
            {(["piece", "spark"] as const).map((value) => <Button key={value} type="button" variant="ghost" role="radio" aria-checked={status === value} onClick={() => setStatus(value)} className={cn("flex-1 rounded-none border-b-2 text-xs uppercase tracking-widest whitespace-normal h-auto min-h-11", status === value ? "border-accent text-foreground" : "border-transparent text-muted-foreground")}>{value === "piece" ? "Finished Piece" : "Dormant Spark"}</Button>)}
          </div>
          {parent && <div className="border-l-2 border-accent pl-4 space-y-4">
            <p className="text-sm text-muted-foreground">From <span className="text-foreground">{parent.title}</span></p>
            <Field label="Why this direction? (optional)" htmlFor="ne-branch-note"><input id="ne-branch-note" className={fieldCls} value={branchNote} onChange={(e) => setBranchNote(e.target.value)} placeholder="What made you follow a different thread?" /></Field>
          </div>}
          <Field label="Title" htmlFor="ne-title">
            <input id="ne-title" className={fieldCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled (for now)" required={!isSpark} />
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
              <input id="ne-era" className={fieldCls} value={eraLabel} onChange={(e) => setEraLabel(e.target.value)} placeholder={isSpark ? "Optional" : "e.g. Winter Reset"} required={!isSpark} />
            </Field>
            <Field label="Feeling" htmlFor="ne-emotion">
              <input id="ne-emotion" className={fieldCls} value={emotionTag} onChange={(e) => setEmotionTag(e.target.value)} placeholder={isSpark ? "Optional" : "One word"} required={!isSpark} />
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
              required={!isSpark}
            />
          </Field>

          <div className="space-y-3">
            <p className="text-label">{isSpark ? "Rough image (optional)" : "The work"}</p>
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
                    <button type="button" aria-label="Remove file" onClick={() => { setMedia({ kind: "preset", id: "digital-cat" }); setHasMedia(false); }} className="hover-highlight">
                      <X size={14} />
                    </button>
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {medium === "web-ui" ? "Screenshot shown if the live site can't be embedded. " : ""}
                  Images are resized automatically. Videos up to {(MAX_VIDEO_BYTES / 1024 / 1024).toFixed(0)} MB.
                </p>
                {mediaError && <p className="text-sm text-destructive">{mediaError}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2" aria-label="Or pick a cover">
              {(Object.keys(PRESET_COVERS) as PresetCoverId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => { setMedia({ kind: "preset", id: pid }); setHasMedia(true); }}
                  aria-label={`Use cover: ${PRESET_COVERS[pid].label}`}
                  aria-pressed={(!isSpark || hasMedia) && media.kind === "preset" && media.id === pid}
                  className={cn(
                    "w-12 h-16 overflow-hidden border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    (!isSpark || hasMedia) && media.kind === "preset" && media.id === pid ? "border-accent" : "border-transparent opacity-60 hover:opacity-100",
                  )}
                >
                  <img src={PRESET_COVERS[pid].src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {(medium === "web-ui" || isSpark) && (
            <Field label={isSpark ? "Rough link (optional)" : "Live URL"} htmlFor="ne-live-url">
              <input
                id="ne-live-url"
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                className={fieldCls}
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="https://..."
                aria-invalid={liveUrlInvalid}
                aria-describedby="ne-live-url-hint"
              />
              <p id="ne-live-url-hint" className={cn("text-xs pt-1", liveUrlInvalid ? "text-destructive" : "text-muted-foreground")}>
                {liveUrlInvalid ? "That doesn't look like a web address, e.g. https://my-site.com" : "Optional — the live site is shown in a browser frame on the piece's page."}
              </p>
            </Field>
          )}

          <Collapsible open={recipeOpen} onOpenChange={setRecipeOpen} className="border-y border-separator">
            <CollapsibleTrigger className="w-full flex items-center justify-between py-4 text-label hover-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span>Craft / AI Recipe <span className="normal-case tracking-normal">(optional)</span></span>
              <ChevronDown size={16} aria-hidden className={cn("transition-transform", recipeOpen && "rotate-180")} />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-6 pb-6">
              <Field label="Model / Medium tools" htmlFor="ne-recipe-model">
                <input id="ne-recipe-model" className={fieldCls} value={recipeModel} onChange={(e) => setRecipeModel(e.target.value)} placeholder="e.g. image model v6, gouache, Figma" />
              </Field>
              <Field label="Prompt / Key settings" htmlFor="ne-recipe-prompt">
                <textarea id="ne-recipe-prompt" rows={3} className={cn(fieldCls, "resize-none text-sm")} value={recipePrompt} onChange={(e) => setRecipePrompt(e.target.value)} placeholder="The prompt, seed, brush, canvas size…" />
              </Field>
              <Field label="Workflow notes" htmlFor="ne-recipe-workflow">
                <textarea id="ne-recipe-workflow" rows={3} className={cn(fieldCls, "resize-none text-sm")} value={recipeWorkflow} onChange={(e) => setRecipeWorkflow(e.target.value)} placeholder="Steps, edits, what you kept and threw away" />
              </Field>
            </CollapsibleContent>
          </Collapsible>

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
            <Button
              type="submit"
              disabled={!canSubmit}
              className="bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest transition-opacity disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {saving ? "Saving…" : isSpark ? "Save Spark" : "Add to portfolio"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="text-xs uppercase tracking-widest text-muted-foreground hover-highlight">
              Cancel
            </Button>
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
