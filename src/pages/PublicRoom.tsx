import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { Layout } from "@/components/Layout";
import { MediaPreview } from "@/components/MediaPreview";
import { MediumBadge } from "@/components/MediumBadge";
import { VoiceMemoPlayer } from "@/components/VoiceMemoPlayer";
import { AiRecipeDrawer, hasRecipe } from "@/components/AiRecipeDrawer";
import { formatArtworkDate } from "@/data/artworks";
import { fetchPublicRoom, type PublishedRoomRecord } from "@/lib/publish";

export default function PublicRoom() {
  const { slug } = useParams();
  const [record, setRecord] = useState<PublishedRoomRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setStep(0);
    setRevealedIds({});
    if (!slug) {
      setLoading(false);
      return;
    }
    fetchPublicRoom(slug)
      .then((res) => {
        if (active) setRecord(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <Layout hideFooter>
        <div className="h-screen" aria-busy="true" />
      </Layout>
    );
  }

  if (!record) {
    return (
      <Layout>
        <section className="container-wide py-24 space-y-4">
          <p className="text-label">Showcase</p>
          <h1 className="font-display text-4xl font-bold">This room isn’t published.</h1>
          <Link to="/" className="inline-block text-xs uppercase tracking-widest hover-highlight pt-2">
            Return home
          </Link>
        </section>
      </Layout>
    );
  }

  const { room, pieces } = record.payload_json;
  const clampedStep = Math.min(step, Math.max(0, pieces.length - 1));
  const currentPayload = pieces[clampedStep];
  const current = currentPayload?.artwork;
  const isBlindHidden = Boolean(room.blindMode && current && !revealedIds[current.id]);

  return (
    <Layout hideFooter>
      <section className="container-wide pt-10 md:pt-14 pb-24 space-y-12">
        <header className="space-y-6 border-b border-separator pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-label">Curated Showcase Room</span>
            {pieces.length > 0 && (
              <span className="text-label tabular-nums">
                {String(clampedStep + 1).padStart(2, "0")} / {String(pieces.length).padStart(2, "0")}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-4xl md:text-6xl font-bold tracking-tight">{room.title}</h1>
            {room.subtitle && <p className="text-muted-foreground max-w-xl">{room.subtitle}</p>}
          </div>

          {room.introAudioUrl && (
            <div className="max-w-xl space-y-2">
              <p className="text-label">Room intro note</p>
              <VoiceMemoPlayer
                seed={`public-room-intro-${room.id}`}
                size="compact"
                audioUrl={room.introAudioUrl}
                audioMeta={{ durationSeconds: room.introDurationSec ?? 0, recordedAt: room.createdAt }}
                label={`${room.title} intro note`}
              />
            </div>
          )}
        </header>

        {!current ? (
          <p className="text-muted-foreground py-12">No pieces are available in this room.</p>
        ) : (
          <div className="space-y-10">
            <MediaPreview
              preview={current.mediaPreview}
              liveUrl={current.medium === "web-ui" ? current.liveUrl : undefined}
              title={current.title}
              pins={current.voicePins ?? []}
              hidePins={isBlindHidden}
            />

            {isBlindHidden ? (
              <div className="border border-separator p-8 md:p-10 max-w-xl mx-auto text-center space-y-4">
                <p className="text-label">Blind mode</p>
                <h2 className="font-display text-2xl md:text-3xl font-bold">{current.title}</h2>
                <p className="font-serif italic text-muted-foreground">
                  Take a moment with the work before revealing its medium and voice.
                </p>
                <button
                  type="button"
                  onClick={() => setRevealedIds((prev) => ({ ...prev, [current.id]: true }))}
                  className="inline-flex items-center gap-2 bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest"
                >
                  Reveal Story
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-10 border-t border-separator pt-10">
                <div className="space-y-3">
                  <h2 className="font-display text-3xl font-bold tracking-tight">{current.title}</h2>
                  <div className="flex flex-wrap gap-2 items-center">
                    <MediumBadge medium={current.medium} />
                    {current.emotionTag && (
                      <span className="text-[10px] uppercase tracking-widest px-2.5 py-1 border border-separator text-muted-foreground">
                        {current.emotionTag}
                      </span>
                    )}
                  </div>
                  <p className="text-label">
                    {current.eraLabel ? `${current.eraLabel} · ` : ""}
                    {formatArtworkDate(current.dateCreated, "long")}
                  </p>
                  {currentPayload.externalVideoUrl && (
                    <a
                      href={currentPayload.externalVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs uppercase tracking-widest text-accent hover-highlight pt-2"
                    >
                      Watch external video <ArrowUpRight size={13} aria-hidden />
                    </a>
                  )}
                </div>

                <div className="md:col-span-2 space-y-6">
                  {current.initialDriveNote && (
                    <blockquote className="font-serif text-xl md:text-2xl leading-snug text-foreground">
                      “{current.initialDriveNote}”
                    </blockquote>
                  )}
                  <VoiceMemoPlayer
                    seed={`public-room-${room.id}-${current.id}`}
                    audioUrl={current.audioUrl}
                    audioMeta={current.audioMeta}
                    sealedUntil={current.sealedUntil}
                    label={`${current.title} memo`}
                  />
                  {hasRecipe(current.aiRecipe) && <AiRecipeDrawer recipe={current.aiRecipe} />}
                </div>
              </div>
            )}

            <nav className="flex items-center justify-between border-t border-separator pt-6" aria-label="Room sequence">
              <button
                type="button"
                disabled={clampedStep === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
              >
                <ArrowLeft size={14} aria-hidden /> Previous
              </button>
              <button
                type="button"
                disabled={clampedStep >= pieces.length - 1}
                onClick={() => setStep((s) => Math.min(pieces.length - 1, s + 1))}
                className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-foreground hover-highlight disabled:opacity-30 disabled:pointer-events-none"
              >
                Next <ArrowRight size={14} aria-hidden />
              </button>
            </nav>
          </div>
        )}
      </section>
    </Layout>
  );
}
