import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, X } from "lucide-react";
import type { Artwork } from "@/data/artworks";
import { formatRelativeElapsed } from "@/lib/relativeTime";
import { useResolvedMediaUrl } from "@/lib/media";

interface RevisitStripProps {
  artworks: Artwork[];
}

export function RevisitStrip({ artworks }: RevisitStripProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const candidates = useMemo(() => {
    return artworks.filter(
      (a) => a.audioUrl && (!a.revisitMemos || a.revisitMemos.length === 0),
    );
  }, [artworks]);

  const current = candidates.length > 0 ? candidates[index % candidates.length] : null;
  const resolvedAudio = useResolvedMediaUrl(current?.audioUrl ?? null);

  useEffect(() => {
    setPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [current?.id]);

  if (collapsed || !current) return null;

  const elapsed = formatRelativeElapsed(current.dateCreated);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
    }
  };

  return (
    <div className="container-wide pt-4">
      <div className="rounded-md bg-card border border-[var(--ara-hairline)] px-4 py-2.5 flex items-center justify-between gap-4">
        <audio
          ref={audioRef}
          src={resolvedAudio}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />

        <div className="min-w-0 flex items-center gap-3 text-xs">
          <span className="w-1.5 h-1.5 rounded-full bg-foreground/50 shrink-0" aria-hidden />
          <p className="truncate text-muted-foreground">
            <span className="font-mono-meta text-[11px] opacity-80">
              {elapsed || current.dateCreated}
            </span>
            <span className="mx-2 opacity-40">·</span>
            <span className="text-foreground font-medium">{current.title}</span>
            <span className="hidden sm:inline text-muted-foreground"> — listen back and leave a reply</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={togglePlay}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--ara-hairline)] text-foreground/80 hover:text-foreground hover:bg-hover-bg transition-colors duration-150"
          >
            {playing ? <Pause size={11} aria-hidden /> : <Play size={11} aria-hidden />}
            <span>{playing ? "Pause" : "Play"}</span>
          </button>

          <Link
            to={`/work/${current.id}`}
            className="px-2.5 py-1 rounded bg-foreground text-background hover:bg-foreground/90 transition-colors duration-150"
          >
            Reflect
          </Link>

          {candidates.length > 1 && (
            <button
              type="button"
              onClick={() => setIndex((i) => (i + 1) % candidates.length)}
              className="px-2 py-1 text-muted-foreground hover:text-foreground transition-colors duration-150"
            >
              Next
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Hide revisit reminder"
            className="p-1 text-muted-foreground/60 hover:text-foreground transition-colors duration-150"
          >
            <X size={13} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
