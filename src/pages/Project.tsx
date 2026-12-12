import { useEffect, useRef, useState } from "react";
import { useParams, Navigate, Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  GitBranch,
  Globe,
  Mic,
  MoreHorizontal,
  Play,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { MediaPreview } from "@/components/MediaPreview";
import { InlineAudioPlayer } from "@/components/InlineAudioPlayer";
import { TypographicCard } from "@/components/TypographicCard";
import { StoryModeEditor } from "@/components/StoryModeEditor";
import { VoiceRecorder, type RecordedTake } from "@/components/VoiceRecorder";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { LineageStrip } from "@/components/LineageStrip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatArtworkDate, type Artwork } from "@/data/artworks";
import {
  addRevisitMemo,
  attachVoiceMemo,
  deleteArtwork,
  exportArchiveBlob,
  todayISODate,
  updateArtworkStory,
  useArtwork,
  useArtworks,
  useStoreReady,
} from "@/data/artworkStore";
import { downloadJsonFile, useResolvedMediaUrl } from "@/lib/media";
import { useAuth } from "@/context/AuthContext";
import { isCloudMirrorConfigured } from "@/lib/supabase";
import { getPublishedArtworkStatus, publishArtwork, unpublishArtwork } from "@/lib/publish";
import { cn } from "@/lib/utils";

const Project = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const artwork = useArtwork(id);
  const all = useArtworks();
  const navigate = useNavigate();
  const ready = useStoreReady();
  const { user, setAuthOpen } = useAuth();

  const [branchOpen, setBranchOpen] = useState(false);
  const [recorder, setRecorder] = useState<null | "original" | "revisit">(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sequencePlaying, setSequencePlaying] = useState(false);
  const sequenceAudioRef = useRef<HTMLAudioElement | null>(null);
  const resolvedSequenceFirst = useResolvedMediaUrl(artwork?.audioUrl);
  const resolvedSequenceSecond = useResolvedMediaUrl(
    artwork?.revisitMemos?.[artwork.revisitMemos.length - 1]?.audioUrl,
  );

  const blindParam = searchParams.get("blind") === "1";
  const [blindEnabled, setBlindEnabled] = useState(blindParam);
  const [revealed, setRevealed] = useState(false);

  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [publishBlind, setPublishBlind] = useState(false);
  const [externalVideoUrl, setExternalVideoUrl] = useState("");
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    setRecorder(null);
    setSaveError(null);
    setBranchOpen(false);
    setCompareOpen(false);
    const defaultBlind = searchParams.get("blind") === "1" || Boolean(artwork?.blindRevealDefault);
    setBlindEnabled(defaultBlind);
    setRevealed(false);
    return () => {
      if (sequenceAudioRef.current) {
        sequenceAudioRef.current.pause();
        sequenceAudioRef.current = null;
      }
      setSequencePlaying(false);
    };
  }, [id, artwork?.blindRevealDefault, searchParams]);

  useEffect(() => {
    if (!id || !isCloudMirrorConfigured) return;
    getPublishedArtworkStatus(id).then((status) => {
      if (status) {
        setPublishedSlug(status.slug);
        setPublishBlind(status.blind_reveal);
        setExternalVideoUrl(status.externalVideoUrl ?? "");
      } else {
        setPublishedSlug(null);
      }
    });
  }, [id, user]);

  if (!artwork) {
    if (!ready) {
      return (
        <Layout noPadding>
          <div className="h-screen" aria-busy="true" />
        </Layout>
      );
    }
    return <Navigate to="/" replace />;
  }

  const {
    title,
    dateCreated,
    eraLabel,
    medium,
    emotionTag,
    initialDriveNote,
    audioUrl,
    audioMeta,
    waveformPeaks,
    mediaPreview,
    retrospectiveNotes = [],
    revisitMemos = [],
    liveUrl,
    aiRecipe,
    sealedUntil,
    storyBlocks = [],
  } = artwork;

  const hasVisualCover =
    artwork.hasVisualCover !== false &&
    !(mediaPreview.kind === "image" && mediaPreview.src === "/placeholder.svg");
  const isBlindHidden = blindEnabled && !revealed;
  const parent = artwork.parentId ? all.find((a) => a.id === artwork.parentId) : undefined;
  const latestRevisit = revisitMemos[revisitMemos.length - 1];
  const metaLine = [eraLabel, emotionTag, formatArtworkDate(dateCreated, "long")]
    .filter((part) => Boolean(part && part.trim()))
    .join(" · ");

  const saveTake = async (take: RecordedTake) => {
    setSaving(true);
    try {
      if (recorder === "original") {
        await attachVoiceMemo(artwork.id, {
          audioUrl: take.audioUrl,
          audioMeta: {
            durationSeconds: take.durationSeconds,
            recordedAt: take.recordedAt,
            recordedOn: "Browser recording",
          },
          ...(take.sealedUntil ? { sealedUntil: take.sealedUntil } : {}),
          ...(take.waveformPeaks ? { waveformPeaks: take.waveformPeaks } : {}),
        });
      } else {
        await addRevisitMemo(artwork.id, {
          audioUrl: take.audioUrl,
          durationSeconds: take.durationSeconds,
          recordedAt: take.recordedAt,
          waveformPeaks: take.waveformPeaks,
        });
      }
      setSaveError(null);
      setRecorder(null);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const playThenNowSequence = () => {
    if (!resolvedSequenceFirst || !resolvedSequenceSecond) return;
    if (sequencePlaying && sequenceAudioRef.current) {
      sequenceAudioRef.current.pause();
      sequenceAudioRef.current = null;
      setSequencePlaying(false);
      return;
    }

    const first = new Audio(resolvedSequenceFirst);
    sequenceAudioRef.current = first;
    setSequencePlaying(true);

    first.onended = () => {
      const second = new Audio(resolvedSequenceSecond);
      sequenceAudioRef.current = second;
      second.onended = () => {
        setSequencePlaying(false);
        sequenceAudioRef.current = null;
      };
      second.onerror = () => {
        setSequencePlaying(false);
        sequenceAudioRef.current = null;
      };
      second.play().catch(() => setSequencePlaying(false));
    };

    first.onerror = () => {
      setSequencePlaying(false);
      sequenceAudioRef.current = null;
    };

    first.play().catch(() => setSequencePlaying(false));
  };

  const toggleVisibility = async () => {
    if (!isCloudMirrorConfigured || !user) {
      setAuthOpen(true);
      return;
    }
    setPublishing(true);
    try {
      if (publishedSlug) {
        await unpublishArtwork(artwork.id);
        setPublishedSlug(null);
        toast.success("Moved back to private");
      } else {
        const rec = await publishArtwork(artwork, {
          blindReveal: publishBlind,
          externalVideoUrl: medium === "ai-video" ? externalVideoUrl : undefined,
        });
        setPublishedSlug(rec.slug);
        toast.success("Published to showcase");
      }
    } catch (err) {
      toast.error("Could not update visibility", { description: (err as Error).message });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Layout>
      <div className="container-wide py-8 md:py-12 space-y-16">
        {/* Top Utility Bar */}
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors duration-150"
          >
            <ArrowLeft size={14} aria-hidden />
            <span>Wall</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={publishing}
              onClick={toggleVisibility}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] bg-card px-3 py-1.5 text-xs text-foreground/85 hover:text-foreground hover:bg-hover-bg transition-colors duration-150"
            >
              <Globe size={12} aria-hidden />
              <span>
                {publishing
                  ? "Updating…"
                  : publishedSlug
                    ? "Public"
                    : "Private"}
              </span>
            </button>

            {publishedSlug && (
              <button
                type="button"
                onClick={() => {
                  const shareUrl = `${window.location.origin}/s/${publishedSlug}`;
                  navigator.clipboard?.writeText(shareUrl);
                  toast.success("Share link copied", { description: shareUrl });
                }}
                aria-label="Copy share link"
                className="p-2 rounded-md border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground transition-colors"
              >
                <Copy size={13} aria-hidden />
              </button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Piece actions"
                  className="p-2 rounded-md border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground transition-colors"
                >
                  <MoreHorizontal size={14} aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="border-[var(--ara-hairline)] bg-card">
                <DropdownMenuItem
                  onClick={() => {
                    const next = !blindEnabled;
                    setBlindEnabled(next);
                    setPublishBlind(next);
                    setRevealed(false);
                  }}
                  className="text-xs gap-2 cursor-pointer"
                >
                  <EyeOff size={13} aria-hidden />
                  <span>{blindEnabled ? "Disable Blind Reveal" : "Blind Reveal"}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      const blob = await exportArchiveBlob();
                      downloadJsonFile(`ara-archive-${todayISODate()}.json`, blob);
                      toast.success("Archive exported");
                    } catch (err) {
                      toast.error("Export failed", { description: (err as Error).message });
                    }
                  }}
                  className="text-xs gap-2 cursor-pointer"
                >
                  <Download size={13} aria-hidden />
                  <span>Export JSON</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setDeleteOpen(true)}
                  className="text-xs gap-2 text-destructive focus:text-destructive cursor-pointer"
                >
                  <Trash2 size={13} aria-hidden />
                  <span>Delete</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {isBlindHidden ? (
          <section className="py-16 max-w-xl mx-auto text-center space-y-5" aria-label="Blind reveal">
            <p className="text-xs text-muted-foreground">Blind reveal</p>
            <p className="text-lg md:text-xl text-foreground/90 leading-relaxed">
              Notes and the voice behind this piece are tucked away for a moment.
            </p>
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="inline-flex items-center gap-2 rounded-md bg-foreground text-background px-5 py-2.5 text-xs font-medium"
            >
              Reveal story
            </button>
          </section>
        ) : (
          <>
            {/* Unboxed 60/40 Hero Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start" aria-label="Piece overview">
              {/* Left 60% (7 cols): Full natural-aspect media or typographic specimen */}
              <div className="lg:col-span-7 space-y-4">
                {hasVisualCover ? (
                  <div className="w-full overflow-hidden rounded-md bg-card">
                    <MediaPreview
                      preview={mediaPreview}
                      mode="full"
                      liveUrl={medium === "web-ui" ? liveUrl : undefined}
                      title={title}
                    />
                  </div>
                ) : (
                  <div className="rounded-md overflow-hidden">
                    <TypographicCard artwork={artwork} className="min-h-[260px] p-6 md:p-8" />
                  </div>
                )}

                {liveUrl && medium !== "web-ui" && (
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <span>{liveUrl}</span>
                    <ExternalLink size={12} aria-hidden />
                  </a>
                )}
              </div>

              {/* Right 40% (5 cols): Metadata, title, pull-quote, scrubbable audio */}
              <div className="lg:col-span-5 space-y-6">
                {metaLine && (
                  <p className="font-mono-meta text-xs text-muted-foreground">
                    {metaLine}
                  </p>
                )}

                <h1 className="text-3xl md:text-4xl font-semibold tracking-[-0.03em] text-foreground">
                  {title}
                </h1>

                {initialDriveNote?.trim() && (
                  <blockquote className="text-base md:text-lg leading-relaxed text-foreground/90 border-l border-[var(--ara-hairline-hi)] pl-4">
                    “{initialDriveNote.trim()}”
                  </blockquote>
                )}

                {audioUrl ? (
                  <InlineAudioPlayer
                    seed={artwork.id}
                    audioUrl={audioUrl}
                    audioMeta={audioMeta}
                    peaks={waveformPeaks}
                    sealedUntil={sealedUntil}
                    variant="original"
                    label={`Original note for ${title}`}
                  />
                ) : recorder === "original" ? (
                  <RecorderPanel
                    heading="Record original voice note"
                    confirmLabel="Save voice note"
                    saving={saving}
                    error={saveError}
                    onConfirm={saveTake}
                    onCancel={() => setRecorder(null)}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setRecorder("original")}
                    className="w-full rounded-md border border-[var(--ara-hairline)] bg-card px-4 py-3 inline-flex items-center justify-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Mic size={13} aria-hidden />
                    <span>Attach voice note</span>
                  </button>
                )}

                {(aiRecipe?.model || aiRecipe?.prompt || aiRecipe?.tools || aiRecipe?.notes || retrospectiveNotes.length > 0) && (
                  <div className="pt-4 border-t border-[var(--ara-hairline)] space-y-3 text-sm text-muted-foreground">
                    {aiRecipe?.notes && <p className="text-foreground/85">{aiRecipe.notes}</p>}
                    {aiRecipe?.model && (
                      <p>
                        <span className="text-foreground/70">Tools: </span>
                        {aiRecipe.model}
                      </p>
                    )}
                    {aiRecipe?.tools && <p>{aiRecipe.tools}</p>}
                    {retrospectiveNotes.map((note, idx) => (
                      <p key={idx}>
                        <span className="font-mono-meta text-xs opacity-70 mr-2">
                          {formatArtworkDate(note.writtenAt)}
                        </span>
                        {note.note}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Editorial Story Mode (centered plain-background reading column max-w-[680px]) */}
            <div className="pt-8 border-t border-[var(--ara-hairline)]">
              <div className="max-w-[680px] mx-auto mb-6">
                <h2 className="text-sm font-medium text-muted-foreground">Story</h2>
              </div>
              <StoryModeEditor
                blocks={storyBlocks}
                onSave={(nextBlocks) => updateArtworkStory(artwork.id, nextBlocks)}
              />
            </div>

            {/* Quiet Vertical Evolution Thread */}
            <section className="max-w-[680px] mx-auto pt-8 border-t border-[var(--ara-hairline)] space-y-6" aria-label="Evolution">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-lg font-medium tracking-[-0.02em] text-foreground">
                  Evolution
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  {audioUrl && latestRevisit?.audioUrl && (
                    <button
                      type="button"
                      onClick={playThenNowSequence}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <Play size={12} aria-hidden />
                      <span>{sequencePlaying ? "Stop sequence" : "Play then & now"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setRecorder(recorder === "revisit" ? null : "revisit")}
                    className="inline-flex items-center gap-1.5 rounded-md bg-foreground text-background px-3 py-1.5 text-xs font-medium hover:bg-foreground/90 transition-colors"
                  >
                    <Mic size={12} aria-hidden />
                    <span>Add reflection</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBranchOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <GitBranch size={12} aria-hidden />
                    <span>Branch</span>
                  </button>
                </div>
              </div>

              {recorder === "revisit" && (
                <RecorderPanel
                  heading="New reflection"
                  hint="Appended below without altering the original note."
                  confirmLabel="Save reflection"
                  saving={saving}
                  error={saveError}
                  onConfirm={saveTake}
                  onCancel={() => setRecorder(null)}
                />
              )}

              {revisitMemos.length > 0 ? (
                <div className="space-y-4 border-l border-[var(--ara-hairline)] pl-5">
                  {revisitMemos.map((memo, idx) => (
                    <div key={memo.id ?? idx} className="space-y-2">
                      <p className="font-mono-meta text-xs text-muted-foreground">
                        {memo.label || `Reflection ${idx + 1} · ${formatArtworkDate(memo.recordedAt)}`}
                      </p>
                      {memo.note && (
                        <p className="text-sm text-foreground/90 leading-relaxed">“{memo.note}”</p>
                      )}
                      {memo.audioUrl && (
                        <InlineAudioPlayer
                          seed={memo.id ?? `${artwork.id}-rv-${idx}`}
                          audioUrl={memo.audioUrl}
                          audioMeta={{ durationSeconds: memo.durationSec, recordedAt: memo.recordedAt }}
                          peaks={memo.waveformPeaks}
                          compact
                          variant="revisit"
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No follow-up reflections recorded yet.
                </p>
              )}

              {parent && (
                <Collapsible open={compareOpen} onOpenChange={setCompareOpen} className="pt-4 border-t border-[var(--ara-hairline)]">
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="w-full flex items-center justify-between py-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <span>Branched from {parent.title}</span>
                      <ChevronDown
                        size={14}
                        className={cn("transition-transform duration-200", compareOpen && "rotate-180")}
                        aria-hidden
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3">
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">{parent.title}</p>
                      {parent.initialDriveNote?.trim() && (
                        <p className="text-sm text-foreground/85">“{parent.initialDriveNote.trim()}”</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">{title}</p>
                      {initialDriveNote?.trim() && (
                        <p className="text-sm text-foreground/85">“{initialDriveNote.trim()}”</p>
                      )}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}

              <LineageStrip artwork={artwork} all={all} onBranch={() => setBranchOpen(true)} />
            </section>
          </>
        )}
      </div>

      <NewEntrySheet
        key={`entry-${artwork.id}`}
        open={branchOpen}
        onOpenChange={setBranchOpen}
        parent={artwork}
        onCreated={(createdId) => navigate(`/work/${createdId}`)}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="border-[var(--ara-hairline)] bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this piece?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes “{title}” and its local recordings from this browser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                await deleteArtwork(artwork.id);
                toast.success("Piece deleted");
                navigate("/");
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
};

interface RecorderPanelProps {
  heading: string;
  hint?: string;
  confirmLabel: string;
  saving: boolean;
  error: string | null;
  onConfirm: (take: RecordedTake) => void;
  onCancel: () => void;
}

function RecorderPanel({ heading, hint, confirmLabel, saving, error, onConfirm, onCancel }: RecorderPanelProps) {
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{heading}</p>
      {hint && <p className="text-xs text-muted-foreground/80">{hint}</p>}
      <VoiceRecorder
        confirmLabel={saving ? "Saving…" : confirmLabel}
        onCancel={onCancel}
        onConfirm={(t) => !saving && onConfirm(t)}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export default Project;
