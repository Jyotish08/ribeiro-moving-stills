import { useState } from "react";
import { Upload, X, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { VoiceCapsuleRecorder } from "./VoiceCapsuleRecorder";
import type { RecordedTake } from "./VoiceRecorder";
import { cn } from "@/lib/utils";
import { type Artwork, type MediaPreview } from "@/data/artworks";
import { addArtwork, canCreateEntry, type NewArtworkInput } from "@/data/artworkStore";
import { MAX_VIDEO_BYTES, blobToDataUrl, imageFileToDataUrl, normalizeLiveUrl, videoPosterDataUrl } from "@/lib/media";
import { ARTIFACT_DOMAINS, ARTIFACT_DOMAIN_LIST, type ArtifactDomain } from "@/types/artifact";

type MediaChoice =
  | { kind: "specimen" }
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
  const [domain, setDomain] = useState<ArtifactDomain>(initialStatus === "spark" ? "SPARK" : "CODE_BUILD");
  const [branchNote, setBranchNote] = useState("");
  const [title, setTitle] = useState("");
  const [eraLabel, setEraLabel] = useState("");
  const [emotionTag, setEmotionTag] = useState("");
  const [drive, setDrive] = useState("");
  const [surface, setSurface] = useState<"specimen" | "visual">("specimen");
  const [media, setMedia] = useState<MediaChoice>({ kind: "specimen" });
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [enrichmentOpen, setEnrichmentOpen] = useState(false);
  const [liveUrl, setLiveUrl] = useState("");
  const [processNotes, setProcessNotes] = useState("");

  const domainMeta = ARTIFACT_DOMAINS[domain];
  const status: "piece" | "spark" = domain === "SPARK" ? "spark" : "piece";
  const isSpark = status === "spark";
  const medium = domainMeta.legacyMedium;

  const handleDomainSelect = (next: ArtifactDomain) => {
    setDomain(next);
    const nextMeta = ARTIFACT_DOMAINS[next];
    if (nextMeta.defaultSurface === "specimen" && media.kind === "specimen") {
      setSurface("specimen");
    } else if (nextMeta.defaultSurface === "visual") {
      setSurface("visual");
    }
  };

  const reset = () => {
    const defaultDomain: ArtifactDomain = initialStatus === "spark" ? "SPARK" : "CODE_BUILD";
    setDomain(defaultDomain);
    setBranchNote("");
    setTitle("");
    setEraLabel("");
    setEmotionTag("");
    setDrive("");
    setSurface("specimen");
    setMedia({ kind: "specimen" });
    setMediaError(null);
    setTake(null);
    setError(null);
    setEnrichmentOpen(false);
    setLiveUrl("");
    setProcessNotes("");
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setMediaError(null);
    setMediaBusy(true);
    try {
      if (file.type.startsWith("image/")) {
        setMedia({ kind: "image", src: await imageFileToDataUrl(file), name: file.name });
        setSurface("visual");
      } else if (file.type.startsWith("video/")) {
        if (file.size > MAX_VIDEO_BYTES) {
          throw new Error(`Videos need to be under ${(MAX_VIDEO_BYTES / 1024 / 1024).toFixed(0)} MB to save in the browser.`);
        }
        const [src, poster] = await Promise.all([blobToDataUrl(file), videoPosterDataUrl(file)]);
        setMedia({ kind: "video", src, poster, name: file.name });
        setSurface("visual");
      } else {
        throw new Error("Please choose an image or a video file.");
      }
    } catch (e) {
      setMediaError((e as Error).message);
    } finally {
      setMediaBusy(false);
    }
  };

  const normalizedLiveUrl = liveUrl.trim() ? normalizeLiveUrl(liveUrl) : null;
  const liveUrlInvalid = liveUrl.trim() !== "" && !normalizedLiveUrl;
  const canSubmit =
    canCreateEntry({
      status,
      title,
      audioUrl: take?.audioUrl ?? null,
      eraLabel,
      emotionTag,
      initialDriveNote: drive,
    }) &&
    !mediaBusy &&
    !liveUrlInvalid &&
    !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const alt = `${title.trim()} — ${domainMeta.label}`;
    const hasVisual = surface === "visual" && media.kind !== "specimen";
    const mediaPreview: MediaPreview =
      media.kind === "image" && surface === "visual"
        ? { kind: "image", src: media.src, alt }
        : media.kind === "video" && surface === "visual"
          ? { kind: "video", src: media.src, poster: media.poster, alt }
          : { kind: "image", src: "/placeholder.svg", alt };

    const now = new Date().toISOString();
    const input: NewArtworkInput & { domain?: ArtifactDomain; hasVisualCover?: boolean } = {
      status,
      domain,
      hasVisualCover: hasVisual,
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
    if (processNotes.trim()) {
      input.aiRecipe = { notes: processNotes.trim() };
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

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto border-separator p-6 md:p-10 pb-0">
        <SheetHeader className="text-left space-y-3 mb-8">
          <p className="text-label">ARA // Archive</p>
          <SheetTitle className="font-display text-3xl md:text-4xl font-bold tracking-tight">
            {parent ? "New direction" : "Archive an Artifact"}
          </SheetTitle>
          <SheetDescription>
            Saved privately in browser IndexedDB. Lock your conviction while it is still fresh.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={submit} className="space-y-8">
          {parent && (
            <div className="border-l-2 border-accent pl-4 space-y-4">
              <p className="text-sm text-muted-foreground">
                Branching from <span className="text-foreground">{parent.title}</span>
              </p>
              <Field label="Why this direction? (optional)" htmlFor="ne-branch-note">
                <input
                  id="ne-branch-note"
                  className={fieldCls}
                  value={branchNote}
                  onChange={(e) => setBranchNote(e.target.value)}
                  placeholder="What made you follow a different thread?"
                />
              </Field>
            </div>
          )}

          {/* Stage 1: Minimum Viable Memory */}
          <div className="space-y-6">
            <p className="text-label text-accent">Stage 1 · Minimum Viable Memory (Required)</p>

            {/* 1. Domain selector grid */}
            <fieldset className="space-y-3">
              <legend className="text-label mb-2">Domain</legend>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Artifact domain">
                {ARTIFACT_DOMAIN_LIST.map((d) => {
                  const active = domain === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleDomainSelect(d.id)}
                      className={cn(
                        "text-left p-2.5 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "bg-accent text-accent-foreground border-accent"
                          : "border-separator text-muted-foreground hover:text-foreground hover:border-foreground/40",
                      )}
                    >
                      <span className="block font-mono text-[10px] uppercase tracking-widest opacity-80">
                        {d.badge}
                      </span>
                      <span className="block text-xs font-medium mt-0.5">{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* 2. Title */}
            <Field label="Title" htmlFor="ne-title">
              <input
                id="ne-title"
                className={fieldCls}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={domainMeta.titlePlaceholder}
                required={!isSpark}
              />
            </Field>

            {/* 3. Initial Conviction / What Shifted? */}
            <Field label="Initial Conviction / What Shifted?" htmlFor="ne-drive">
              <textarea
                id="ne-drive"
                rows={3}
                className={`${fieldCls} resize-none`}
                value={drive}
                onChange={(e) => setDrive(e.target.value)}
                placeholder={domainMeta.drivePrompt}
                required
              />
            </Field>

            {/* 4. Compact 2-column row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Field label="Era / Chapter" htmlFor="ne-era">
                <input
                  id="ne-era"
                  className={fieldCls}
                  value={eraLabel}
                  onChange={(e) => setEraLabel(e.target.value)}
                  placeholder={isSpark ? "Optional" : "e.g. Winter Reset"}
                  required={!isSpark}
                />
              </Field>
              <Field label="Mental State / Feeling" htmlFor="ne-emotion">
                <input
                  id="ne-emotion"
                  className={fieldCls}
                  value={emotionTag}
                  onChange={(e) => setEmotionTag(e.target.value)}
                  placeholder={isSpark ? "Optional" : "One word"}
                  required={!isSpark}
                />
              </Field>
            </div>
          </div>

          {/* Stage 2: Original Voice Capsule */}
          <div className="space-y-3 pt-2 border-t border-separator">
            <p className="text-label text-accent pt-2">Stage 2 · Original Voice Capsule</p>
            <VoiceCapsuleRecorder take={take} onTakeChange={setTake} />
          </div>

          {/* Stage 3: Optional Enrichment */}
          <Collapsible
            open={enrichmentOpen}
            onOpenChange={setEnrichmentOpen}
            className="border-t border-separator pt-4"
          >
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center justify-between text-label hover:text-foreground transition-colors"
              >
                <span>Stage 3 · Optional Enrichment</span>
                <ChevronDown
                  size={14}
                  className={cn("transition-transform", enrichmentOpen && "rotate-180")}
                  aria-hidden
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-6 pt-5">
              {/* 1. Artifact Surface */}
              <div className="space-y-3">
                <p className="text-label">Artifact Surface</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={surface === "specimen"}
                    onClick={() => {
                      setSurface("specimen");
                      setMedia({ kind: "specimen" });
                    }}
                    className={cn(
                      "text-xs uppercase tracking-widest px-3 py-2 border transition-colors",
                      surface === "specimen"
                        ? "bg-accent text-accent-foreground border-accent"
                        : "border-separator text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Typographic Specimen Card (No Image Required)
                  </button>
                  <label className="inline-flex items-center gap-2 text-xs uppercase tracking-widest px-3 py-2 border border-separator text-muted-foreground hover:text-foreground cursor-pointer">
                    <Upload size={13} aria-hidden />
                    <span>Upload Image or Video</span>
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
                </div>

                {mediaError && <p className="text-xs text-destructive">{mediaError}</p>}

                {surface === "visual" && media.kind !== "specimen" && (
                  <div className="flex items-center justify-between border border-separator p-2.5 text-xs">
                    <span className="truncate">{media.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMedia({ kind: "specimen" });
                        setSurface("specimen");
                      }}
                      aria-label="Remove uploaded media"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Process & Context Notes */}
              <Field label="Process & Context Notes (optional)" htmlFor="ne-process">
                <textarea
                  id="ne-process"
                  rows={2}
                  className={`${fieldCls} resize-none`}
                  value={processNotes}
                  onChange={(e) => setProcessNotes(e.target.value)}
                  placeholder="Tools, constraints, or context you want to remember"
                />
              </Field>

              {/* 3. Reference / Repo / Proof URL */}
              <Field label="Reference / Repo / Proof URL (optional)" htmlFor="ne-live-url">
                <input
                  id="ne-live-url"
                  type="url"
                  className={fieldCls}
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="https://github.com/..."
                />
                {liveUrlInvalid && (
                  <p className="text-xs text-destructive mt-1">Enter a valid http(s) URL.</p>
                )}
              </Field>
            </CollapsibleContent>
          </Collapsible>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="sticky bottom-0 -mx-6 md:-mx-10 px-6 md:px-10 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-background border-t border-separator">
            <Button
              type="submit"
              disabled={!canSubmit}
              className="w-full min-h-[44px] rounded-none bg-accent text-accent-foreground text-xs uppercase tracking-widest py-3.5"
            >
              {saving ? "Locking…" : "LOCK & ARCHIVE ARTIFACT"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-label">
        {label}
      </label>
      {children}
    </div>
  );
}
