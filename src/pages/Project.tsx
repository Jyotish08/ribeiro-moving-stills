import { useEffect, useRef, useState } from "react";
import { useParams, Navigate, Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Mic, EyeOff, Globe, Copy, Play, Download, GitBranch, ExternalLink, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { MediaPreview } from "@/components/MediaPreview";
import { ArtifactSpecimenCard } from "@/components/ArtifactSpecimenCard";
import { ArchivalAudioPlayer } from "@/components/ArchivalAudioPlayer";
import { VoiceRecorder, type RecordedTake } from "@/components/VoiceRecorder";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { LineageStrip } from "@/components/LineageStrip";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatArtworkDate, type Artwork } from "@/data/artworks";
import { addRevisitMemo, attachVoiceMemo, exportArchiveBlob, todayISODate, useArtwork, useArtworks, useStoreReady } from "@/data/artworkStore";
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
    if (!ready) return <Layout noPadding><div className="h-screen" aria-busy="true" /></Layout>;
    return <Navigate to="/work" replace />;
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
    mediaPreview,
    retrospectiveNotes,
    revisitMemos = [],
    liveUrl,
    aiRecipe,
  } = artwork;

  const hasVisualCover = (artwork as Artwork & { hasVisualCover?: boolean }).hasVisualCover !== false;
  const isBlindHidden = blindEnabled && !revealed;
  const parent = artwork.parentId ? all.find((a) => a.id === artwork.parentId) : undefined;
  const latestRevisit = revisitMemos[revisitMemos.length - 1];

  const save = async (take: RecordedTake) => {
    setSaving(true);
    try {
      if (recorder === "original") {
        await attachVoiceMemo(artwork.id, {
          audioUrl: take.audioUrl,
          audioMeta: { durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Browser recording" },
          ...(take.sealedUntil ? { sealedUntil: take.sealedUntil } : {}),
        });
      } else {
        await addRevisitMemo(artwork.id, take);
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

  return (
    <Layout showEchelonFooter>
      <div className="container-wide py-8 md:py-12 space-y-12">
        {/* Top Breadcrumb */}
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/work"
            className="min-h-[44px] inline-flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft size={16} aria-hidden /> Back to Archive
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            {eraLabel} · {formatArtworkDate(dateCreated)}
          </span>
        </div>

        {isBlindHidden ? (
          <section className="border border-separator bg-card p-8 md:p-12 max-w-2xl mx-auto text-center space-y-5" aria-label="Blind reveal">
            <p className="text-label">Pure work first</p>
            <p className="font-serif italic text-xl md:text-2xl text-foreground/90">
              Context notes and the voice behind this artifact are tucked away.
            </p>
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="min-h-[44px] inline-flex items-center gap-2 bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest"
            >
              Reveal Story
            </button>
          </section>
        ) : (
          <>
            {/* ZONE 1: Primary Viewport — The Artifact & Locked Original Capsule */}
            <section aria-label="Artifact and Original Capsule" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Visual Media OR Full-Size Typographic Specimen */}
              <div className="lg:col-span-7 space-y-6">
                <div className="border border-separator overflow-hidden bg-card">
                  {hasVisualCover ? (
                    <div className="aspect-[4/3] w-full">
                      <MediaPreview preview={mediaPreview} mode="full" />
                    </div>
                  ) : (
                    <div className="min-h-[320px]">
                      <ArtifactSpecimenCard artwork={artwork} className="border-0 min-h-[320px] p-6 md:p-8" />
                    </div>
                  )}
                </div>

                {(aiRecipe?.notes || retrospectiveNotes || liveUrl) && (
                  <div className="border border-separator bg-card p-5 space-y-3">
                    <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      Process & Context Notes
                    </p>
                    {aiRecipe?.notes && <p className="text-sm text-foreground/90 leading-relaxed">{aiRecipe.notes}</p>}
                    {retrospectiveNotes && <p className="text-sm text-muted-foreground leading-relaxed">{retrospectiveNotes}</p>}
                    {liveUrl && (
                      <a
                        href={liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-accent hover:underline"
                      >
                        Reference / Repo / Proof <ExternalLink size={12} aria-hidden />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Framed Immutable Original Capsule */}
              <div className="lg:col-span-5 border border-separator bg-card p-6 space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-separator pb-3">
                  <span className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 border border-separator bg-background text-foreground">
                    [•] Immutable Original Capsule
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    {formatArtworkDate(dateCreated, "long")}
                  </span>
                </div>

                <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-foreground">
                  {title}
                </h1>

                <div className="flex flex-wrap gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest px-2.5 py-1 border border-separator">
                    {eraLabel}
                  </span>
                  {emotionTag && (
                    <span className="font-mono text-[10px] uppercase tracking-widest px-2.5 py-1 border border-separator text-muted-foreground">
                      {emotionTag}
                    </span>
                  )}
                </div>

                <blockquote className="font-serif italic text-lg md:text-xl leading-relaxed text-foreground border-l-2 border-accent pl-4">
                  “{initialDriveNote}”
                </blockquote>

                {audioUrl ? (
                  <ArchivalAudioPlayer
                    src={audioUrl}
                    variant="original"
                    durationSeconds={audioMeta.durationSeconds}
                  />
                ) : recorder === "original" ? (
                  <RecorderPanel
                    heading="Lock Original Voice Capsule"
                    confirmLabel="Lock Original Capsule"
                    saving={saving}
                    error={saveError}
                    onConfirm={save}
                    onCancel={() => setRecorder(null)}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setRecorder("original")}
                    className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 border border-separator text-xs uppercase tracking-widest hover:border-foreground transition-colors"
                  >
                    <Mic size={14} aria-hidden /> Attach Original Voice Capsule
                  </button>
                )}
              </div>
            </section>

            {/* ZONE 2: The Drift — Append-Only Revisit Timeline */}
            <section aria-label="The Drift Revisit Timeline" className="border-t border-separator pt-10 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    Zone 2 · The Drift
                  </p>
                  <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight mt-1">
                    Append-Only Revisit Timeline
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {audioUrl && latestRevisit?.audioUrl && (
                    <button
                      type="button"
                      onClick={playThenNowSequence}
                      className="min-h-[44px] inline-flex items-center gap-2 border border-separator px-4 py-2 text-xs uppercase tracking-widest hover:border-foreground transition-colors"
                    >
                      <Play size={13} aria-hidden />
                      {sequencePlaying ? "Stop Sequence" : "Play Then → Now Sequence"}
                    </button>
                  )}
                  <button
                    type="button"
                    data-cursor="action"
                    onClick={() => setRecorder(recorder === "revisit" ? null : "revisit")}
                    className="min-h-[44px] inline-flex items-center gap-2 bg-accent text-accent-foreground px-4 py-2 text-xs uppercase tracking-widest hover:bg-[#8F82FF] transition-colors"
                  >
                    <Mic size={13} aria-hidden /> + Record a Revisit Reflection
                  </button>
                </div>
              </div>

              {recorder === "revisit" && (
                <div className="border border-separator bg-card p-5">
                  <RecorderPanel
                    heading="New Revisit Reflection"
                    hint="Appends to your timeline without altering the locked original capsule."
                    confirmLabel="Append Revisit"
                    saving={saving}
                    error={saveError}
                    onConfirm={save}
                    onCancel={() => setRecorder(null)}
                  />
                </div>
              )}

              {revisitMemos.length > 0 ? (
                <div className="space-y-4 border-l border-separator pl-5">
                  {revisitMemos.map((memo, idx) => (
                    <div key={memo.id ?? idx} className="border border-separator bg-card p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                          Revisit #{idx + 1} · {formatArtworkDate(memo.recordedAt)}
                        </span>
                      </div>
                      {memo.note && (
                        <p className="font-serif italic text-base text-foreground/90">“{memo.note}”</p>
                      )}
                      {memo.audioUrl && (
                        <ArchivalAudioPlayer
                          src={memo.audioUrl}
                          variant="revisit"
                          durationSeconds={memo.durationSeconds}
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No revisit reflections recorded yet.
                </p>
              )}
            </section>

            {/* ZONE 3: Creative Lineage — Roots & Branches */}
            <section aria-label="Creative Lineage" className="border-t border-separator pt-10 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    Zone 3 · Creative Lineage
                  </p>
                  <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight mt-1">
                    Roots & Branches
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setBranchOpen(true)}
                  className="min-h-[44px] inline-flex items-center gap-2 border border-separator px-4 py-2 text-xs uppercase tracking-widest hover:border-foreground transition-colors self-start sm:self-auto"
                >
                  <GitBranch size={13} aria-hidden /> + Branch a New Direction
                </button>
              </div>

              <LineageStrip artwork={artwork} all={all} onBranch={() => setBranchOpen(true)} />

              {parent && (
                <Collapsible open={compareOpen} onOpenChange={setCompareOpen} className="border border-separator bg-card p-4">
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="min-h-[44px] w-full flex items-center justify-between text-xs uppercase tracking-widest text-foreground"
                    >
                      <span>Compare Directions (Branched From: {parent.title})</span>
                      <ChevronDown size={14} className={cn("transition-transform", compareOpen && "rotate-180")} aria-hidden />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-separator mt-3">
                    <div className="space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        Parent · {parent.title}
                      </p>
                      <p className="font-serif italic text-sm text-foreground/85">“{parent.initialDriveNote}”</p>
                    </div>
                    <div className="space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        Current · {title}
                      </p>
                      <p className="font-serif italic text-sm text-foreground/85">“{initialDriveNote}”</p>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </section>

            {/* ZONE 4: Curation & Public Mirror Footer Bar */}
            <section aria-label="Curation and Public Mirror" className="border border-separator bg-card p-6 space-y-4">
              <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Zone 4 · Curation & Public Mirror
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  aria-pressed={publishBlind}
                  onClick={() => setPublishBlind((v) => !v)}
                  className={cn(
                    "min-h-[44px] inline-flex items-center gap-1.5 text-xs uppercase tracking-widest px-4 py-2 border transition-colors",
                    publishBlind
                      ? "bg-accent text-accent-foreground border-accent"
                      : "border-separator text-muted-foreground hover:text-foreground",
                  )}
                >
                  <EyeOff size={13} aria-hidden /> Blind Reveal: {publishBlind ? "ON" : "OFF"}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const blob = await exportArchiveBlob();
                      downloadJsonFile(`ara-archive-${todayISODate()}.json`, blob);
                      toast.success("Artifact archive exported");
                    } catch (err) {
                      toast.error("Export failed", { description: (err as Error).message });
                    }
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 text-xs uppercase tracking-widest px-4 py-2 border border-separator hover:border-foreground transition-colors"
                >
                  <Download size={13} aria-hidden /> Export Artifact (.JSON)
                </button>

                <button
                  type="button"
                  data-cursor="action"
                  disabled={publishing}
                  onClick={async () => {
                    if (!isCloudMirrorConfigured || !user) {
                      setAuthOpen(true);
                      return;
                    }
                    setPublishing(true);
                    try {
                      const rec = await publishArtwork(artwork, {
                        blindReveal: publishBlind,
                        externalVideoUrl: medium === "ai-video" ? externalVideoUrl : undefined,
                      });
                      setPublishedSlug(rec.slug);
                      toast.success("Synced to Public Mirror");
                    } catch (err) {
                      toast.error("Sync failed", { description: (err as Error).message });
                    } finally {
                      setPublishing(false);
                    }
                  }}
                  className="min-h-[44px] inline-flex items-center gap-2 bg-accent text-accent-foreground px-4 py-2 text-xs uppercase tracking-widest disabled:opacity-40"
                >
                  <Globe size={13} aria-hidden />
                  {publishing ? "Syncing…" : publishedSlug ? "Update Public Mirror" : "Sync to Public Mirror"}
                </button>

                {publishedSlug && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const shareUrl = `${window.location.origin}/s/${publishedSlug}`;
                        navigator.clipboard?.writeText(shareUrl);
                        toast.success("Share link copied", { description: shareUrl });
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 text-xs uppercase tracking-widest border border-separator px-4 py-2"
                    >
                      <Copy size={13} aria-hidden /> Copy Share Link
                    </button>
                    <button
                      type="button"
                      disabled={publishing}
                      onClick={async () => {
                        setPublishing(true);
                        try {
                          await unpublishArtwork(artwork.id);
                          setPublishedSlug(null);
                          toast.success("Removed from Public Mirror");
                        } catch (err) {
                          toast.error("Unpublish failed", { description: (err as Error).message });
                        } finally {
                          setPublishing(false);
                        }
                      }}
                      className="min-h-[44px] text-xs uppercase tracking-widest text-muted-foreground hover:text-destructive px-2"
                    >
                      Unpublish
                    </button>
                  </>
                )}
              </div>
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
      <p className="text-label">{heading}</p>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <VoiceRecorder confirmLabel={saving ? "Saving…" : confirmLabel} onCancel={onCancel} onConfirm={(t) => !saving && onConfirm(t)} />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export default Project;
