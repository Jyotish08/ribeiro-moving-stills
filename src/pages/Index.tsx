import { useMemo, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { FloatingCaptureDock } from "@/components/FloatingCaptureDock";
import { InlineAudioPlayer } from "@/components/InlineAudioPlayer";
import { Layout } from "@/components/Layout";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { formatArtworkDate, formatDuration, getCoverImage, type Artwork } from "@/data/artworks";
import { useArtworks, useStoreReady } from "@/data/artworkStore";
import { useResolvedMediaUrl } from "@/lib/media";
import { resolveArtifactDomain } from "@/types/artifact";

type WallFilter = "All" | "Builds" | "Visual" | "Writing" | "Sound" | "Sparks";

const filters: WallFilter[] = ["All", "Builds", "Visual", "Writing", "Sound", "Sparks"];

function wallCategory(artwork: Artwork): WallFilter {
  const domain = resolveArtifactDomain(
    (artwork as Artwork & { domain?: string }).domain ?? (artwork.status === "spark" ? "SPARK" : artwork.medium),
  );
  if (domain === "CODE_BUILD" || domain === "STUDY_PROOF") return "Builds";
  if (domain === "WRITING") return "Writing";
  if (domain === "AUDIO_MUSIC") return "Sound";
  if (domain === "SPARK") return "Sparks";
  return "Visual";
}

function WallImage({ artwork }: { artwork: Artwork }) {
  const src = useResolvedMediaUrl(getCoverImage(artwork));
  return <img src={src} alt={artwork.mediaPreview.alt} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.015]" />;
}

function Waveform({ seed }: { seed: string }) {
  return (
    <div className="flex h-6 items-center gap-[3px]" aria-hidden>
      {Array.from({ length: 22 }, (_, index) => {
        const value = ((seed.charCodeAt(index % seed.length) + index * 17) % 17) + 4;
        return <span key={index} className="w-px rounded-full bg-white/25" style={{ height: value }} />;
      })}
    </div>
  );
}

function WallCard({ artwork, index }: { artwork: Artwork; index: number }) {
  const hasVisual =
    (artwork as Artwork & { hasVisualCover?: boolean }).hasVisualCover !== false &&
    artwork.mediaPreview.kind !== "image"
      ? true
      : (artwork as Artwork & { hasVisualCover?: boolean }).hasVisualCover !== false &&
        artwork.mediaPreview.kind === "image" &&
        artwork.mediaPreview.src !== "/placeholder.svg";
  const sizeClass =
    index % 7 === 0
      ? "lg:col-span-2"
      : index % 7 === 3
        ? "lg:row-span-2"
        : "";

  return (
    <Link to={`/work/${artwork.id}`} className={`group min-w-0 ${sizeClass}`}>
      {hasVisual ? (
        <div className={`overflow-hidden bg-card ${index % 7 === 3 ? "aspect-[3/4] lg:h-full lg:min-h-[560px]" : index % 7 === 0 ? "aspect-[16/9]" : "aspect-[4/3]"}`}>
          <WallImage artwork={artwork} />
        </div>
      ) : (
        <div className={`flex flex-col justify-between border border-white/[0.08] bg-[#14161D] p-6 ${index % 7 === 3 ? "min-h-[420px]" : "aspect-[4/3] min-h-[260px]"}`}>
          <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
            <span>{wallCategory(artwork)}</span>
            <span>{formatArtworkDate(artwork.dateCreated)}</span>
          </div>
          <blockquote className="max-w-[28rem] text-xl font-medium leading-snug tracking-[-0.025em] sm:text-2xl">
            “{artwork.initialDriveNote || artwork.title}”
          </blockquote>
          <div className="flex items-end justify-between gap-4">
            <Waveform seed={artwork.id} />
            {artwork.audioUrl && (
              <span className="font-mono text-[10px] text-muted-foreground">{formatDuration(artwork.audioMeta.durationSeconds)}</span>
            )}
          </div>
        </div>
      )}
      <div className="flex items-start justify-between gap-4 py-3">
        <h2 className="text-sm font-medium tracking-[-0.01em]">{artwork.title}</h2>
        <time className="shrink-0 font-mono text-[10px] text-muted-foreground">{formatArtworkDate(artwork.dateCreated)}</time>
      </div>
    </Link>
  );
}

function RevisitStrip({ pieces }: { pieces: Artwork[] }) {
  const candidates = pieces.filter((piece) => piece.audioUrl && (!piece.revisitMemos || piece.revisitMemos.length === 0));
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  const piece = candidates[index % Math.max(candidates.length, 1)];
  const thumb = useResolvedMediaUrl(piece ? getCoverImage(piece) : null);
  if (!piece) return null;

  return (
    <section className="border-y border-white/[0.08]" aria-label="Revisit an older piece">
      <div className="mx-auto max-w-[1480px] px-5 sm:px-8 lg:px-12">
        <div className="flex min-h-20 items-center gap-3 py-3 sm:gap-5">
          <button type="button" onClick={() => setOpen((value) => !value)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-white/[0.05] hover:text-foreground" aria-label={open ? "Collapse revisit" : "Expand revisit"}>
            <ChevronDown size={14} className={`transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
          </button>
          <img src={thumb} alt="" className="h-11 w-11 shrink-0 object-cover" />
          <p className="min-w-0 flex-1 truncate text-sm text-foreground/90">
            You made <span className="font-medium text-foreground">{piece.title}</span> 3 months ago — still feel the same?
          </p>
          {open && (
            <div className="hidden w-44 md:block">
              <InlineAudioPlayer src={piece.audioUrl!} durationSeconds={piece.audioMeta.durationSeconds} compact label={piece.title} />
            </div>
          )}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link to={`/work/${piece.id}`} className="rounded-full px-3 py-2 text-xs text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
              Reflect
            </Link>
            <button type="button" onClick={() => setIndex((value) => (value + 1) % candidates.length)} className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
              Next <ArrowRight size={12} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function EmptyManifesto({ onCreate }: { onCreate: () => void }) {
  return (
    <section className="grid min-h-[calc(100vh-4rem)] place-items-center px-6 py-24 text-center">
      <div className="max-w-5xl">
        <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Your private creative memory</p>
        <h1 className="mt-8 text-[clamp(3.5rem,10vw,9rem)] font-semibold leading-[0.88] tracking-[-0.07em]">
          EVERY DEVOTION<br />IS ART.
        </h1>
        <button type="button" onClick={onCreate} className="mt-10 rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background">
          Drop Your First Piece
        </button>
        <p className="mt-5 text-sm text-muted-foreground">Private &amp; local-first in your browser. Share only what you choose.</p>
      </div>
    </section>
  );
}

export default function Index() {
  const artworks = useArtworks();
  const ready = useStoreReady();
  const [filter, setFilter] = useState<WallFilter>("All");
  const [composerOpen, setComposerOpen] = useState(false);
  const visible = useMemo(
    () => (filter === "All" ? artworks : artworks.filter((artwork) => wallCategory(artwork) === filter)),
    [artworks, filter],
  );

  if (ready && artworks.length === 0) {
    return (
      <Layout hideFooter>
        <EmptyManifesto onCreate={() => setComposerOpen(true)} />
        <NewEntrySheet open={composerOpen} onOpenChange={setComposerOpen} />
      </Layout>
    );
  }

  return (
    <Layout hideFooter>
      <section className="mx-auto max-w-[1480px] px-5 pb-9 pt-12 sm:px-8 sm:pt-16 lg:px-12 lg:pt-20">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Jordan Ribeiro</p>
            <h1 className="mt-3 max-w-3xl text-[clamp(2rem,4.4vw,4.6rem)] font-medium leading-[1.02] tracking-[-0.055em]">
              What you made, what you felt — somewhere it actually belongs.
            </h1>
          </div>
          <div className="flex max-w-full gap-1 overflow-x-auto pb-1" aria-label="Filter wall">
            {filters.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilter(item)}
                aria-pressed={filter === item}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs transition-colors ${
                  filter === item ? "bg-foreground text-background" : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </section>

      <RevisitStrip pieces={artworks} />

      <section className="mx-auto max-w-[1480px] px-5 pb-36 pt-8 sm:px-8 lg:px-12">
        <div className="grid auto-rows-auto grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((artwork, index) => <WallCard key={artwork.id} artwork={artwork} index={index} />)}
        </div>
      </section>

      <FloatingCaptureDock onAddPiece={() => setComposerOpen(true)} />
      <NewEntrySheet open={composerOpen} onOpenChange={setComposerOpen} />
    </Layout>
  );
}
