import { useState } from "react";
import { Link } from "react-router-dom";
import { Mic, MicOff } from "lucide-react";
import { MediumBadge } from "./MediumBadge";
import { ArtifactSpecimenCard } from "./ArtifactSpecimenCard";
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
  const tone = isHovered ? "text-accent-foreground" : "text-muted-foreground";

  return (
    <Link
      to={`/work/${id}`}
      className={`group block border-b border-separator transition-colors duration-300 ${isHovered ? "bg-accent" : ""}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
    >
      <div className="container-wide py-6 md:py-8">
        <div className="flex items-center justify-between gap-4 md:gap-8">
          {/* Title, era/date, initial drive */}
          <div className="flex-1 min-w-0">
            <h3
              className={`text-lg md:text-xl lg:text-2xl font-sans uppercase tracking-wide transition-colors duration-300 ${
                isHovered ? "text-accent-foreground" : "text-foreground"
              }`}
            >
              {title}
            </h3>
            <p className={`mt-1.5 text-[10px] md:text-xs uppercase tracking-widest transition-colors duration-300 ${tone}`}>
              {eraLabel} · {formatArtworkDate(dateCreated)}
            </p>
            <p
              className={`hidden md:block mt-3 max-w-xl text-sm italic truncate transition-colors duration-300 ${
                isHovered ? "text-accent-foreground/80" : "text-foreground/60"
              }`}
            >
              “{initialDriveNote}”
            </p>
          </div>

          {/* Medium + feeling */}
          <div className={`hidden sm:flex items-center gap-2 transition-colors duration-300 ${tone}`}>
            <MediumBadge medium={medium} />
            <span className="hidden lg:inline text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border border-current">
              {emotionTag}
            </span>
          </div>

          {/* Voice memo indicator */}
          <span
            className={`flex items-center gap-1.5 text-xs tabular-nums transition-colors duration-300 ${tone}`}
            aria-label={audioUrl ? `Voice memo, ${formatDuration(audioMeta.durationSeconds)}` : "No voice memo"}
          >
            {audioUrl ? <Mic size={14} aria-hidden /> : <MicOff size={14} aria-hidden />}
            {audioUrl ? formatDuration(audioMeta.durationSeconds) : "—"}
          </span>

          {/* Hover preview */}
          <div
            className={`hidden md:block fixed right-8 lg:right-32 top-1/2 -translate-y-1/2 w-64 lg:w-80 aspect-[3/4] pointer-events-none z-40 transition-all duration-300 ${
              isHovered ? "opacity-100 translate-x-0" : "opacity-0 translate-x-4"
            }`}
          >
            {mediaPreview.kind === "video" && isHovered ? (
              <video src={resolvedVideo} poster={resolvedCover} autoPlay muted loop playsInline className="w-full h-full object-cover" />
            ) : (artwork as Artwork & { hasVisualCover?: boolean }).hasVisualCover === false ? (
              <ArtifactSpecimenCard artwork={artwork} />
            ) : (
              <img src={resolvedCover} alt={mediaPreview.alt} className="w-full h-full object-cover" />
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
