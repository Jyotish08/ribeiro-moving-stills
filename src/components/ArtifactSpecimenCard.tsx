import { formatArtworkDate, type Artwork } from "@/data/artworks";
import { ARTIFACT_DOMAINS, resolveArtifactDomain } from "@/types/artifact";
import { cn } from "@/lib/utils";

interface ArtifactSpecimenCardProps {
  artwork: Artwork;
  className?: string;
}

export function ArtifactSpecimenCard({ artwork, className }: ArtifactSpecimenCardProps) {
  const domain = resolveArtifactDomain(
    (artwork as Artwork & { domain?: string }).domain ??
      (artwork.status === "spark" ? "SPARK" : artwork.medium),
  );
  const meta = ARTIFACT_DOMAINS[domain];
  const hasVoice = Boolean(artwork.audioUrl);

  return (
    <div
      className={cn(
        "w-full h-full bg-background border border-separator p-5 flex flex-col justify-between text-foreground select-none",
        className,
      )}
    >
      {/* Top bar */}
      <div className="flex items-start justify-between gap-3 border-b border-separator pb-3">
        <div className="space-y-1">
          <span className="inline-block font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 border border-separator text-foreground">
            {meta.badge}
          </span>
          {hasVoice && (
            <p className="font-mono text-[10px] uppercase tracking-widest text-foreground flex items-center gap-1.5 pt-1">
              <span className="text-accent" aria-hidden>●</span> VOICE LOCKED
            </p>
          )}
        </div>
        <div className="text-right font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          <p>{artwork.eraLabel}</p>
          <p>{formatArtworkDate(artwork.dateCreated)}</p>
        </div>
      </div>

      {/* Center */}
      <div className="my-auto py-4 space-y-3">
        {artwork.emotionTag && (
          <span className="inline-block text-[10px] uppercase tracking-widest px-2 py-0.5 border border-separator text-muted-foreground">
            {artwork.emotionTag}
          </span>
        )}
        <blockquote className="font-serif italic text-base md:text-lg leading-snug text-foreground/90 line-clamp-4">
          “{artwork.initialDriveNote}”
        </blockquote>
      </div>

      {/* Bottom bar */}
      <div className="flex items-end justify-between gap-3 border-t border-separator pt-3">
        <p className="font-sans text-xs uppercase tracking-wider font-medium truncate text-foreground">
          {artwork.title}
        </p>
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground shrink-0">
          {artwork.status === "spark" ? "NODE // SPARK" : "NODE // ARTIFACT"}
        </span>
      </div>
    </div>
  );
}
