import { Mic } from "lucide-react";
import { formatArtworkDate, formatDuration, type Artwork } from "@/data/artworks";
import { cn } from "@/lib/utils";
import { OrganicWaveform } from "./OrganicWaveform";

interface TypographicCardProps {
  artwork: Artwork;
  className?: string;
}

export function TypographicCard({ artwork, className }: TypographicCardProps) {
  const hasVoice = Boolean(artwork.audioUrl);
  const metaParts = [artwork.eraLabel, formatArtworkDate(artwork.dateCreated)].filter(Boolean);

  return (
    <div
      className={cn(
        "w-full h-full bg-[#131311] text-[#ECEAE4] border border-[rgba(236,234,228,0.08)] p-5 flex flex-col justify-between transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:bg-[#1A1A17] group-hover:border-[rgba(236,234,228,0.16)] select-none",
        className,
      )}
    >
      {/* Top metadata */}
      <div className="flex items-center justify-between gap-3 text-[11px] text-[#6E6B64]">
        <span className="truncate font-mono-meta">
          {metaParts.join(" · ")}
        </span>
        {artwork.emotionTag && (
          <span className="shrink-0 text-[#A3A098]">{artwork.emotionTag}</span>
        )}
      </div>

      {/* Middle title & quote */}
      <div className="my-auto py-2 space-y-2 min-w-0">
        <h3 className="text-base md:text-lg font-medium tracking-[-0.02em] text-[#ECEAE4] line-clamp-2 leading-snug">
          {artwork.title}
        </h3>
        {artwork.initialDriveNote?.trim() && (
          <p className="text-xs md:text-sm text-[#A3A098] line-clamp-2 leading-relaxed">
            “{artwork.initialDriveNote.trim()}”
          </p>
        )}
      </div>

      {/* Bottom static organic waveform + duration */}
      <div className="pt-2 border-t border-[rgba(236,234,228,0.08)] flex items-center gap-3">
        {hasVoice ? (
          <>
            <Mic size={12} className="shrink-0 text-[#A3A098]" aria-hidden />
            <div className="flex-1 min-w-0 opacity-75">
              <OrganicWaveform
                mode="static"
                seed={artwork.id}
                peaks={artwork.waveformPeaks}
                height={22}
                ariaLabel={`Waveform for ${artwork.title}`}
              />
            </div>
            <span className="shrink-0 font-mono-meta text-[11px] text-[#A3A098]">
              {formatDuration(artwork.audioMeta.durationSeconds)}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-[#6E6B64]">
            {artwork.status === "spark" ? "Spark note" : "Written study"}
          </span>
        )}
      </div>
    </div>
  );
}
