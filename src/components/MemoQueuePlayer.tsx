import { Link } from "react-router-dom";
import { Pause, Play, SkipBack, SkipForward, X, ArrowUpRight } from "lucide-react";
import { formatDuration } from "@/data/artworks";
import { useAudioQueue } from "@/context/AudioQueueContext";
import { Button } from "@/components/ui/button";

/** Persistent mini-player; all playback state belongs to the app shell. */
export function MemoQueuePlayer() {
  const { queue, piece, index, playing, current, duration, failed, toggle, previous, next, closeQueue } = useAudioQueue();
  if (!piece) return null;
  const hasPrev = index > 0;
  const hasNext = index < queue.length - 1;
  const progress = duration > 0 ? Math.min(1, current / duration) : 0;

  const btn =
    "w-9 h-9 p-0 shrink-0 flex items-center justify-center text-foreground hover-highlight disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div role="region" aria-label="Memo player" className="pb-[env(safe-area-inset-bottom)] fixed bottom-0 inset-x-0 z-50 border-t border-separator bg-background/95 backdrop-blur">
      <div className="absolute top-0 left-0 h-px bg-accent transition-[width] duration-200" style={{ width: `${progress * 100}%` }} aria-hidden />
      <div className="container-wide py-3 flex items-center gap-3 md:gap-6">
        <div className="flex items-center gap-1">
          <Button variant="ghost" type="button" className={btn} onClick={previous} disabled={!hasPrev} aria-label="Previous memo">
            <SkipBack size={16} fill="currentColor" />
          </Button>
          <Button variant="ghost"
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pause memo" : "Play memo"}
            className="w-10 h-10 p-0 shrink-0 rounded-full bg-accent text-accent-foreground flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
          </Button>
          <Button variant="ghost" type="button" className={btn} onClick={next} disabled={!hasNext} aria-label="Next memo">
            <SkipForward size={16} fill="currentColor" />
          </Button>
        </div>

        <div className="flex-1 min-w-0" aria-live="polite">
          <Link to={`/work/${piece.id}`} className="block truncate text-sm uppercase tracking-wide text-foreground hover-highlight">
            {piece.title}
          </Link>
          <p className="truncate text-[10px] md:text-xs uppercase tracking-widest text-muted-foreground">
            {piece.eraLabel} · {index + 1} / {queue.length} · {formatDuration(current)} / {formatDuration(duration)}
            {failed ? ` · ${failed === piece.title ? "Couldn’t load this memo" : `Skipped “${failed}”`}` : ""}
          </p>
        </div>

        <Link to={`/work/${piece.id}`} className="hidden sm:inline-flex items-center gap-1 text-xs uppercase tracking-widest text-foreground hover-highlight">
          Open piece <ArrowUpRight size={14} aria-hidden />
        </Link>
        <Button variant="ghost" type="button" className={btn} onClick={closeQueue} aria-label="Close memo player">
          <X size={16} />
        </Button>
      </div>
    </div>
  );
}
