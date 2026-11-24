import { useEffect, useState } from "react";
import { useParams, Navigate, Link } from "react-router-dom";
import { ArrowLeft, Mic } from "lucide-react";
import { Layout } from "@/components/Layout";
import { MediumBadge } from "@/components/MediumBadge";
import { MediaPreview } from "@/components/MediaPreview";
import { VoiceMemoPlayer } from "@/components/VoiceMemoPlayer";
import { VoiceRecorder, type RecordedTake } from "@/components/VoiceRecorder";
import { MEDIUM_LABELS, formatArtworkDate } from "@/data/artworks";
import { attachVoiceMemo, useArtwork } from "@/data/artworkStore";

const Project = () => {
  const { id } = useParams();
  const artwork = useArtwork(id);
  const [recording, setRecording] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setRecording(false);
    setSaveError(null);
  }, [id]);

  if (!artwork) {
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
  } = artwork;

  return (
    <Layout noPadding headerRevealMode showEchelonFooter>
      {/* Hero - Full Screen */}
      <section className="relative h-screen overflow-hidden">
        <MediaPreview preview={mediaPreview} mode="background" />
        <div className="absolute inset-0 bg-background/50" />

        <div className="absolute inset-0 flex items-center justify-center z-10">
          <h1 className="font-display text-5xl md:text-7xl lg:text-8xl xl:text-9xl font-bold tracking-tight text-foreground text-center px-4 animate-fade-in">
            {title}
          </h1>
        </div>

        <div className="absolute bottom-8 left-0 right-0 z-10 container-wide">
          <div className="flex flex-wrap justify-between items-end gap-4">
            <div className="space-y-1">
              <p className="text-xs md:text-sm uppercase tracking-widest text-foreground">{eraLabel}</p>
              <p className="text-label">{formatArtworkDate(dateCreated, "long")}</p>
            </div>
            <div className="flex gap-2 text-foreground/80">
              <MediumBadge medium={medium} />
              <span className="text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border border-current">
                {emotionTag}
              </span>
            </div>
          </div>
        </div>
      </section>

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
            <blockquote className="font-serif text-2xl md:text-3xl leading-snug text-foreground">
              “{initialDriveNote}”
            </blockquote>
            {recording ? (
              <div className="space-y-3">
                <p className="text-label">{audioUrl ? "Re-record voice memo" : "Attach a voice memo"}</p>
                <VoiceRecorder
                  confirmLabel="Save memo"
                  onCancel={() => {
                    setRecording(false);
                    setSaveError(null);
                  }}
                  onConfirm={(take: RecordedTake) => {
                    try {
                      attachVoiceMemo(artwork.id, {
                        audioUrl: take.audioUrl,
                        audioMeta: {
                          durationSeconds: take.durationSeconds,
                          recordedAt: take.recordedAt,
                          recordedOn: "Browser recording",
                        },
                      });
                      setSaveError(null);
                      setRecording(false);
                    } catch (e) {
                      setSaveError((e as Error).message);
                    }
                  }}
                />
                {audioUrl && (
                  <p className="text-xs text-muted-foreground">Saving replaces the current memo on this device.</p>
                )}
                {saveError && <p className="text-sm text-destructive">{saveError}</p>}
              </div>
            ) : (
              <div className="space-y-4">
                <VoiceMemoPlayer seed={artwork.id} audioUrl={audioUrl} audioMeta={audioMeta} />
                <button
                  type="button"
                  onClick={() => setRecording(true)}
                  className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-foreground hover-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Mic size={14} aria-hidden />
                  {audioUrl ? "Re-record / Attach voice note" : "Record a voice memo now"}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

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
            <dd>{eraLabel}</dd>
          </div>
          <div>
            <dt className="text-label mb-2">Feeling</dt>
            <dd>{emotionTag}</dd>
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
      </section>

      {/* The Work */}
      <section className="container-wide pb-24 animate-fade-in-up">
        <MediaPreview preview={mediaPreview} />
      </section>

      {/* Retrospective — written later, kept separate from the memo */}
      {retrospectiveNotes && retrospectiveNotes.length > 0 && (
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

      {/* Back Link */}
      <section className="container-wide pb-24">
        <Link to="/work" className="inline-flex items-center gap-3 text-muted-foreground hover-highlight group">
          <ArrowLeft size={20} className="transition-transform group-hover:-translate-x-1" />
          <span>Back to projects</span>
        </Link>
      </section>
    </Layout>
  );
};

export default Project;
