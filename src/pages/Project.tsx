import { useEffect, useState } from "react";
import { useParams, Navigate, Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Mic, MessageCircleReply, MapPin, EyeOff, Eye, Globe, Copy } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { MediumBadge } from "@/components/MediumBadge";
import { MediaPreview } from "@/components/MediaPreview";
import { VoiceMemoPlayer } from "@/components/VoiceMemoPlayer";
import { VoiceRecorder, type RecordedTake } from "@/components/VoiceRecorder";
import { RevisitTimeline } from "@/components/RevisitTimeline";
import { AiRecipeDrawer, hasRecipe } from "@/components/AiRecipeDrawer";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { LineageStrip } from "@/components/LineageStrip";
import { MEDIUM_LABELS, formatArtworkDate } from "@/data/artworks";
import { addRevisitMemo, addVoicePin, attachVoiceMemo, useArtwork, useArtworks, useStoreReady } from "@/data/artworkStore";
import { useAuth } from "@/context/AuthContext";
import { getPublishedArtworkStatus, publishArtwork, unpublishArtwork } from "@/lib/publish";
import { cn } from "@/lib/utils";

const Project = () => {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const artwork = useArtwork(id);
  const all = useArtworks();
  const navigate = useNavigate();
  const [branchOpen, setBranchOpen] = useState(false);
  const ready = useStoreReady();
  const [recorder, setRecorder] = useState<null | "original" | "revisit">(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [placingPin, setPlacingPin] = useState(false);
  const blindParam = searchParams.get("blind") === "1";
  const [blindEnabled, setBlindEnabled] = useState(blindParam);
  const [revealed, setRevealed] = useState(false);
  const { user, setAuthOpen } = useAuth();
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [publishBlind, setPublishBlind] = useState(false);
  const [externalVideoUrl, setExternalVideoUrl] = useState("");
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    setRecorder(null);
    setSaveError(null);
    setBranchOpen(false);
    setPlacingPin(false);
    const defaultBlind = searchParams.get("blind") === "1" || Boolean(artwork?.blindRevealDefault);
    setBlindEnabled(defaultBlind);
    setRevealed(false);
  }, [id, artwork?.blindRevealDefault, searchParams]);

  useEffect(() => {
    if (!id) return;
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
    // Saved pieces load a moment after the page; wait before deciding the piece doesn't exist.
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
    tools,
    retrospectiveNotes,
    revisitMemos,
    liveUrl,
    aiRecipe,
    voicePins = [],
  } = artwork;

  const isBlindHidden = blindEnabled && !revealed;
  const supportsPins = mediaPreview.kind === "image" || mediaPreview.kind === "interactive-ui" || medium === "web-ui";

  const toggleBlindMode = () => {
    const next = !blindEnabled;
    setBlindEnabled(next);
    setRevealed(false);
    setPlacingPin(false);
    const nextParams = new URLSearchParams(searchParams);
    if (next) nextParams.set("blind", "1");
    else nextParams.delete("blind");
    setSearchParams(nextParams, { replace: true });
  };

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

  const actionCls =
    "inline-flex items-center gap-2 text-xs uppercase tracking-widest text-foreground hover-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <Layout noPadding headerRevealMode showEchelonFooter>
      {/* Hero - Full Screen */}
      <section className="relative h-[85svh] min-h-[360px] overflow-hidden">
        <MediaPreview preview={mediaPreview} mode="background" />
        <div className="absolute inset-0 bg-background/50" />

        <div className="absolute inset-0 flex items-center justify-center z-10">
          <h1 className="font-display text-5xl md:text-7xl lg:text-8xl xl:text-9xl font-bold tracking-tight text-foreground text-center px-4 animate-fade-in">
            {title}
          </h1>
        </div>

        <div className="absolute bottom-8 left-0 right-0 z-10 container-wide">
          <div className="flex flex-wrap justify-between items-end gap-4">
            {!isBlindHidden ? (
              <div className="space-y-1">
                <p className="text-xs md:text-sm uppercase tracking-widest text-foreground">{eraLabel}</p>
                <p className="text-label">{formatArtworkDate(dateCreated, "long")}</p>
              </div>
            ) : (
              <span className="text-label text-foreground/70">Blind reveal</span>
            )}
            <div className="flex flex-wrap items-center gap-2 text-foreground/80">
              {!isBlindHidden && (
                <>
                  {artwork.status === "spark" && <span className="text-label border border-current px-2.5 py-1">Dormant Spark</span>}
                  <MediumBadge medium={medium} />
                  {emotionTag && <span className="text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border border-current">
                    {emotionTag}
                  </span>}
                </>
              )}
              <button
                type="button"
                onClick={toggleBlindMode}
                aria-pressed={blindEnabled}
                className={cn(
                  "inline-flex items-center gap-1.5 text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  blindEnabled
                    ? "bg-accent text-accent-foreground border-accent"
                    : "border-current/60 hover:border-current",
                )}
              >
                {blindEnabled ? <Eye size={12} aria-hidden /> : <EyeOff size={12} aria-hidden />}
                Blind Reveal
              </button>
            </div>
          </div>
        </div>
      </section>

      {isBlindHidden ? (
        <section className="container-wide py-16 md:py-24" aria-label="Blind reveal">
          <div className="border border-separator p-8 md:p-12 max-w-2xl mx-auto text-center space-y-5">
            <p className="text-label">Pure work first</p>
            <p className="font-serif italic text-xl md:text-2xl text-foreground/90">
              Medium, process notes, and the voice behind this piece are tucked away.
            </p>
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="inline-flex items-center gap-2 bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest transition-transform duration-300 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Reveal Story
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Voice Time Capsule */}
          <section className="container-wide py-16 md:py-24" aria-labelledby="time-capsule">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-20">
              <div className="space-y-3">
                <p className="text-label">Voice time capsule</p>
                <h2 id="time-capsule" className="text-headline">
                  Recorded when made
                </h2>
                <p className="text-sm text-muted-foreground max-w-xs">
                  Not a polished write-up — the raw voice from the moment this piece started.
                </p>
              </div>

              <div className="md:col-span-2 space-y-8">
                {initialDriveNote && <blockquote className="font-serif text-2xl md:text-3xl leading-snug text-foreground">
                  “{initialDriveNote}”
                </blockquote>}

                {/* The original memo is never replaced once it exists. */}
                {recorder === "original" ? (
                  <RecorderPanel heading="Attach the original memo" saving={saving} error={saveError} onCancel={() => { setRecorder(null); setSaveError(null); }} onConfirm={save} confirmLabel="Save memo" />
                ) : (
                  <VoiceMemoPlayer seed={artwork.id} audioUrl={audioUrl} audioMeta={audioMeta} sealedUntil={artwork.sealedUntil} />
                )}

                {revisitMemos && revisitMemos.length > 0 && <RevisitTimeline revisits={revisitMemos} />}

                {recorder === "revisit" ? (
                  <RecorderPanel heading="Record a revisit note" hint="Talk to the version of you who made this. It's added below the original — nothing is replaced." saving={saving} error={saveError} onCancel={() => { setRecorder(null); setSaveError(null); }} onConfirm={save} confirmLabel="Save revisit note" />
                ) : (
                  recorder === null && (
                    <div className="flex flex-wrap gap-x-8 gap-y-3">
                      <button type="button" onClick={() => setRecorder("revisit")} className={actionCls}>
                        <MessageCircleReply size={14} aria-hidden /> Record a revisit note
                      </button>
                      {!audioUrl && (
                        <button type="button" onClick={() => setRecorder("original")} className={actionCls}>
                          <Mic size={14} aria-hidden /> Attach the original memo
                        </button>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          </section>

          <LineageStrip key={`lineage-${artwork.id}`} artwork={artwork} all={all} onBranch={() => setBranchOpen(true)} />

          {/* Details */}
          <section className="container-wide pb-16 md:pb-24">
            <dl className="grid grid-cols-2 md:grid-cols-5 gap-8 border-t border-separator pt-10">
              <div>
                <dt className="text-label mb-2">Medium</dt>
                <dd>{MEDIUM_LABELS[medium]}</dd>
              </div>
              <div>
                <dt className="text-label mb-2">Created</dt>
                <dd>{formatArtworkDate(dateCreated)}</dd>
              </div>
              <div>
                <dt className="text-label mb-2">Era</dt>
                <dd>{eraLabel || "—"}</dd>
              </div>
              <div>
                <dt className="text-label mb-2">Feeling</dt>
                <dd>{emotionTag || "—"}</dd>
              </div>
              {tools && tools.length > 0 && (
                <div className="col-span-2 md:col-span-1">
                  <dt className="text-label mb-2">Made with</dt>
                  <dd className="space-y-1 text-sm text-muted-foreground">
                    {tools.map((t) => (
                      <p key={t}>{t}</p>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
            {hasRecipe(aiRecipe) && (
              <div className="mt-10 border-t border-separator">
                <AiRecipeDrawer recipe={aiRecipe} />
              </div>
            )}
          </section>
        </>
      )}

      {/* The Work */}
      <section className="container-wide pb-24 animate-fade-in-up space-y-4">
        {!isBlindHidden && supportsPins && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-muted-foreground">
              {placingPin
                ? "Click anywhere on the work to drop a 20-second voice pin."
                : voicePins.length > 0
                  ? `${voicePins.length} voice pin${voicePins.length === 1 ? "" : "s"} on this piece — click a number to listen.`
                  : null}
            </p>
            <button
              type="button"
              aria-pressed={placingPin}
              onClick={() => setPlacingPin((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1.5 text-xs uppercase tracking-widest px-3 py-1.5 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                placingPin
                  ? "bg-accent text-accent-foreground border-accent"
                  : "border-separator text-muted-foreground hover:text-foreground",
              )}
            >
              <MapPin size={13} aria-hidden /> {placingPin ? "Done pinning" : "Drop voice pin"}
            </button>
          </div>
        )}
        <MediaPreview
          preview={mediaPreview}
          liveUrl={medium === "web-ui" ? liveUrl : undefined}
          title={title}
          pins={voicePins}
          placingPin={placingPin}
          hidePins={isBlindHidden}
          onAddPin={async (pin) => {
            await addVoicePin(artwork.id, pin);
            setPlacingPin(false);
          }}
        />
        {!isBlindHidden && artwork.status === "spark" && liveUrl && medium !== "web-ui" && <a href={liveUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-4 text-sm text-muted-foreground hover-highlight break-all">{liveUrl}</a>}
      </section>

      {/* Retrospective — written later, kept separate from the memo */}
      {!isBlindHidden && retrospectiveNotes && retrospectiveNotes.length > 0 && (
        <section className="container-wide pb-24">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-20 border-t border-separator pt-12">
            <div className="space-y-2">
              <p className="text-label">Looking back</p>
              <p className="text-sm text-muted-foreground">Written later, with hindsight.</p>
            </div>
            <div className="md:col-span-2 space-y-8">
              {retrospectiveNotes.map((n) => (
                <div key={n.writtenAt} className="space-y-2">
                  <p className="text-label">{formatArtworkDate(n.writtenAt, "long")}</p>
                  <p className="text-lg md:text-xl leading-relaxed text-muted-foreground">{n.note}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Selective Cloud Showcase Publish */}
      {!isBlindHidden && artwork.status !== "spark" && (
        <section className="container-wide pb-16" aria-label="Publish to Showcase">
          <div className="border-t border-separator pt-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2">
              <p className="text-label">Public Showcase</p>
              <p className="text-sm text-muted-foreground max-w-md">
                {medium === "ai-video"
                  ? "Publishes cover image, voice memos, and recipe only — videos stay local unless you link an external URL."
                  : "Share this piece as a read-only Showcase link while keeping drafts private in your local Studio."}
              </p>
              {medium === "ai-video" && (
                <input
                  type="url"
                  value={externalVideoUrl}
                  onChange={(e) => setExternalVideoUrl(e.target.value)}
                  placeholder="Optional external video URL (https://...)"
                  className="w-full max-w-sm bg-transparent border-b border-separator py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                role="switch"
                aria-checked={publishBlind}
                onClick={() => setPublishBlind((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs uppercase tracking-widest px-3 py-2 border transition-colors",
                  publishBlind ? "bg-accent text-accent-foreground border-accent" : "border-separator text-muted-foreground hover:text-foreground",
                )}
              >
                <EyeOff size={13} aria-hidden /> Blind Reveal
              </button>

              <button
                type="button"
                disabled={publishing}
                onClick={async () => {
                  if (!user) {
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
                    toast.success("Published to Showcase");
                  } catch (err) {
                    toast.error("Publish failed", { description: (err as Error).message });
                  } finally {
                    setPublishing(false);
                  }
                }}
                className="inline-flex items-center gap-2 bg-accent text-accent-foreground px-4 py-2 text-xs uppercase tracking-widest disabled:opacity-40"
              >
                <Globe size={13} aria-hidden />
                {publishing ? "Publishing…" : publishedSlug ? "Update Showcase" : "Publish to Showcase"}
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
                    className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest border border-separator px-3 py-2 hover-highlight"
                  >
                    <Copy size={13} aria-hidden /> Copy share link
                  </button>
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={async () => {
                      setPublishing(true);
                      try {
                        await unpublishArtwork(artwork.id);
                        setPublishedSlug(null);
                        toast.success("Unpublished from Showcase");
                      } catch (err) {
                        toast.error("Unpublish failed", { description: (err as Error).message });
                      } finally {
                        setPublishing(false);
                      }
                    }}
                    className="text-xs uppercase tracking-widest text-muted-foreground hover:text-destructive"
                  >
                    Unpublish
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Back Link */}
      <section className="container-wide pb-24">
        <Link to="/work" className="inline-flex items-center gap-3 text-muted-foreground hover-highlight group">
          <ArrowLeft size={20} className="transition-transform group-hover:-translate-x-1" />
          <span>Back to projects</span>
        </Link>
      </section>
      <NewEntrySheet key={`entry-${artwork.id}`} open={branchOpen} onOpenChange={setBranchOpen} parent={artwork} onCreated={(createdId) => navigate(`/work/${createdId}`)} />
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
