import { useState } from "react";
import { Link } from "react-router-dom";
import { Mic, MicOff } from "lucide-react";
import { MediumBadge } from "./MediumBadge";
import { TypographicCard } from "./TypographicCard";
import {
  formatArtworkDate,
  formatDuration,
  getCoverImage,
  type Artwork,
} from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";

interface ProjectListItemProps {
  artwork: Artwork;
}

export function ProjectListItem({ artwork }: ProjectListItemProps) {
  const [isHovered, setIsHovered] = useState(false);
  const { id, title, eraLabel, dateCreated, medium, emotionTag, initialDriveNote, audioUrl, audioMeta, mediaPreview } = artwork;
  const resolvedCover = useResolvedMediaUrl(getCoverImage(artwork));
  const resolvedVideo = useResolvedMediaUrl(mediaPreview.kind === "video" && isHovered ? mediaPreview.src : null);
  const isTypographic =
    artwork.hasVisualCover === false ||
    (mediaPreview.kind === "image" && mediaPreview.src === "/placeholder.svg");
  const metaParts = [eraLabel, formatArtworkDate(dateCreated)].filter(Boolean);

  return (
    <Link
      to={`/work/${id}`}
      className={`group block border-b border-[var(--ara-hairline)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isHovered ? "bg-card/70" : ""
      }`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
    >
      <div className="container-wide py-5 md:py-6">
        <div className="flex items-center justify-between gap-4 md:gap-8">
          <div className="flex-1 min-w-0">
            <h3 className="text-base md:text-lg font-medium tracking-[-0.02em] text-foreground">
              {title}
            </h3>
            {metaParts.length > 0 && (
              <p className="mt-1 font-mono-meta text-xs text-muted-foreground">
                {metaParts.join(" · ")}
              </p>
            )}
            {initialDriveNote?.trim() && (
              <p className="hidden md:block mt-2 max-w-xl text-sm text-muted-foreground truncate">
                “{initialDriveNote.trim()}”
              </p>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-muted-foreground">
            <MediumBadge medium={medium} />
            {emotionTag && (
              <span className="hidden lg:inline text-xs px-2.5 py-1 rounded border border-[var(--ara-hairline)]">
                {emotionTag}
              </span>
            )}
          </div>

          <span
            className="flex items-center gap-1.5 font-mono-meta text-xs text-muted-foreground"
            aria-label={audioUrl ? `Voice memo, ${formatDuration(audioMeta.durationSeconds)}` : "No voice memo"}
          >
            {audioUrl ? <Mic size={13} aria-hidden /> : <MicOff size={13} aria-hidden />}
            {audioUrl ? formatDuration(audioMeta.durationSeconds) : "—"}
          </span>

          <div
            className={`hidden md:block fixed right-12 top-1/2 -translate-y-1/2 w-72 aspect-[4/3] rounded-md overflow-hidden border border-[var(--ara-hairline)] bg-card pointer-events-none z-40 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isHovered ? "opacity-100 translate-y-[-50%]" : "opacity-0 translate-y-[calc(-50%+4px)]"
            }`}
          >
            {mediaPreview.kind === "video" && isHovered ? (
              <video src={resolvedVideo} poster={resolvedCover} autoPlay muted loop playsInline className="w-full h-full object-cover" />
            ) : isTypographic ? (
              <TypographicCard artwork={artwork} className="border-0" />
            ) : (
              <img src={resolvedCover} alt={mediaPreview.alt} className="w-full h-full object-cover" />
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
