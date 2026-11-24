import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, SkipBack, SkipForward, X, ArrowUpRight } from "lucide-react";
import { formatDuration, type Artwork } from "@/data/artworks";

interface MemoQueuePlayerProps {
  /** Pieces with an original memo, played in this order. */
  queue: Artwork[];
  onClose: () => void;
}

/** Sticky bottom bar that plays original memos one after another. */
export function MemoQueuePlayer({ queue, onClose }: MemoQueuePlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);

  const piece = queue[index];

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !piece) return;
    setCurrent(0);
    setDuration(piece.audioMeta.durationSeconds);
    el.play().catch(() => setPlaying(false));
  }, [index, piece]);

  if (!piece) return null;

  const hasPrev = index > 0;
  const hasNext = index < queue.length - 1;
  const progress = duration > 0 ? Math.min(1, current / duration) : 0;

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setPlaying(false));
    else el.pause();
  };

  const btn =
    "w-9 h-9 flex items-center justify-center text-foreground hover-highlight disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div role="region" aria-label="Memo player" className="fixed bottom-0 inset-x-0 z-50 border-t border-separator bg-background/95 backdrop-blur">
      <div className="absolute top-0 left-0 h-px bg-accent transition-[width] duration-200" style={{ width: `${progress * 100}%` }} aria-hidden />
      <audio
        ref={audioRef}
        src={piece.audioUrl ?? undefined}
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          setFailed(null);
        }}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onEnded={() => (hasNext ? setIndex((i) => i + 1) : setPlaying(false))}
        onError={() => {
          setFailed(piece.title);
          if (hasNext) setIndex((i) => i + 1);
        }}
      />
      <div className="container-wide py-3 flex items-center gap-3 md:gap-6">
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => setIndex((i) => i - 1)} disabled={!hasPrev} aria-label="Previous memo">
            <SkipBack size={16} fill="currentColor" />
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pause memo" : "Play memo"}
            className="w-10 h-10 rounded-full bg-accent text-accent-foreground flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
          </button>
          <button type="button" className={btn} onClick={() => setIndex((i) => i + 1)} disabled={!hasNext} aria-label="Next memo">
            <SkipForward size={16} fill="currentColor" />
          </button>
        </div>

        <div className="flex-1 min-w-0" aria-live="polite">
          <Link to={`/work/${piece.id}`} className="block truncate text-sm uppercase tracking-wide text-foreground hover-highlight">
            {piece.title}
          </Link>
          <p className="truncate text-[10px] md:text-xs uppercase tracking-widest text-muted-foreground">
            {piece.eraLabel} · {index + 1} / {queue.length} · {formatDuration(current)} / {formatDuration(duration)}
            {failed && failed !== piece.title ? ` · skipped “${failed}” (couldn't load)` : ""}
          </p>
        </div>

        <Link to={`/work/${piece.id}`} className="hidden sm:inline-flex items-center gap-1 text-xs uppercase tracking-widest text-foreground hover-highlight">
          Open piece <ArrowUpRight size={14} aria-hidden />
        </Link>
        <button type="button" className={btn} onClick={onClose} aria-label="Close memo player">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
