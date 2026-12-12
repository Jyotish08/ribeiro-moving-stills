import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Layout } from "@/components/Layout";
import { MediaPreview } from "@/components/MediaPreview";
import { MediumBadge } from "@/components/MediumBadge";
import { VoiceMemoPlayer } from "@/components/VoiceMemoPlayer";
import { RevisitTimeline } from "@/components/RevisitTimeline";
import { StoryModeEditor } from "@/components/StoryModeEditor";
import { AiRecipeDrawer, hasRecipe } from "@/components/AiRecipeDrawer";
import { MEDIUM_LABELS, formatArtworkDate } from "@/data/artworks";
import { fetchPublicArtwork, type PublishedArtworkRecord } from "@/lib/publish";

export default function PublicPiece() {
  const { slug } = useParams();
  const [record, setRecord] = useState<PublishedArtworkRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRevealed(false);
    if (!slug) {
      setLoading(false);
      return;
    }
    fetchPublicArtwork(slug)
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
      <Layout noPadding>
        <div className="h-screen" aria-busy="true" />
      </Layout>
    );
  }

  if (!record) {
    return (
      <Layout>
        <section className="container-wide py-24 space-y-4">
          <p className="text-label">Showcase</p>
          <h1 className="font-display text-4xl font-bold">This piece isn’t published.</h1>
          <p className="text-muted-foreground">It may have been unpublished or moved back to the private Studio.</p>
          <Link to="/" className="inline-block text-xs uppercase tracking-widest hover-highlight pt-2">
            Return home
          </Link>
        </section>
      </Layout>
    );
  }

  const { artwork, externalVideoUrl } = record.payload_json;
  const isBlindHidden = (record.blind_reveal || Boolean(artwork.blindRevealDefault)) && !revealed;

  return (
    <Layout noPadding headerRevealMode showEchelonFooter>
      <section className="relative h-[85svh] min-h-[360px] overflow-hidden">
        <MediaPreview preview={artwork.mediaPreview} mode="background" />
        <div className="absolute inset-0 bg-background/50" />
        <div className="absolute inset-0 flex items-center justify-center z-10">
          <h1 className="font-display text-5xl md:text-7xl lg:text-8xl xl:text-9xl font-bold tracking-tight text-foreground text-center px-4">
            {artwork.title}
          </h1>
        </div>
        <div className="absolute bottom-8 left-0 right-0 z-10 container-wide">
          <div className="flex flex-wrap justify-between items-end gap-4">
            {!isBlindHidden ? (
              <div className="space-y-1">
                <p className="text-xs md:text-sm uppercase tracking-widest text-foreground">{artwork.eraLabel}</p>
                <p className="text-label">{formatArtworkDate(artwork.dateCreated, "long")}</p>
              </div>
            ) : (
              <span className="text-label text-foreground/70">Blind reveal</span>
            )}
            {!isBlindHidden && (
              <div className="flex flex-wrap gap-2 text-foreground/80">
                <MediumBadge medium={artwork.medium} />
                {artwork.emotionTag && (
                  <span className="text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border border-current">
                    {artwork.emotionTag}
                  </span>
                )}
              </div>
            )}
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
              className="inline-flex items-center gap-2 bg-accent text-accent-foreground px-6 py-3 text-xs uppercase tracking-widest"
            >
              Reveal Story
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="container-wide py-16 md:py-24" aria-labelledby="public-time-capsule">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-20">
              <div className="space-y-3">
                <p className="text-label">Voice time capsule</p>
                <h2 id="public-time-capsule" className="text-headline">
                  Recorded when made
                </h2>
              </div>
              <div className="md:col-span-2 space-y-8">
                {artwork.initialDriveNote && (
                  <blockquote className="font-serif text-2xl md:text-3xl leading-snug text-foreground">
                    “{artwork.initialDriveNote}”
                  </blockquote>
                )}
                <VoiceMemoPlayer
                  seed={artwork.id}
                  audioUrl={artwork.audioUrl}
                  audioMeta={artwork.audioMeta}
                  sealedUntil={artwork.sealedUntil}
                />
                {artwork.revisitMemos && artwork.revisitMemos.length > 0 && (
                  <RevisitTimeline revisits={artwork.revisitMemos} />
                )}
              </div>
            </div>
          </section>

          <section className="container-wide pb-16 md:pb-24">
            <dl className="grid grid-cols-2 md:grid-cols-4 gap-8 border-t border-separator pt-10">
              <div>
                <dt className="text-label mb-2">Medium</dt>
                <dd>{MEDIUM_LABELS[artwork.medium]}</dd>
              </div>
              <div>
                <dt className="text-label mb-2">Created</dt>
                <dd>{formatArtworkDate(artwork.dateCreated)}</dd>
              </div>
              <div>
                <dt className="text-label mb-2">Era</dt>
                <dd>{artwork.eraLabel || "—"}</dd>
              </div>
              <div>
                <dt className="text-label mb-2">Feeling</dt>
                <dd>{artwork.emotionTag || "—"}</dd>
              </div>
            </dl>
            {hasRecipe(artwork.aiRecipe) && (
              <div className="mt-10 border-t border-separator">
                <AiRecipeDrawer recipe={artwork.aiRecipe} />
              </div>
            )}
          </section>
        </>
      )}

      <section className="container-wide pb-24 space-y-12">
        <MediaPreview
          preview={artwork.mediaPreview}
          liveUrl={artwork.medium === "web-ui" ? artwork.liveUrl : undefined}
          title={artwork.title}
          pins={artwork.voicePins ?? []}
          hidePins={isBlindHidden}
        />
        {!isBlindHidden && artwork.storyBlocks && artwork.storyBlocks.length > 0 && (
          <StoryModeEditor blocks={artwork.storyBlocks} readOnly />
        )}
        {!isBlindHidden && externalVideoUrl && (
          <a
            href={externalVideoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-accent hover-highlight pt-2"
          >
            Watch external video <ArrowUpRight size={13} aria-hidden />
          </a>
        )}
      </section>
    </Layout>
  );
}
