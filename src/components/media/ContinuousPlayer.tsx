import { useEffect, useRef, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";

export interface QueueTrack {
  id: string;
  title: string;
  audioUrl?: string;
  startSec?: number;
  endSec?: number;
}

interface ContinuousPlayerProps {
  tracks: QueueTrack[];
  initialIndex?: number;
  onClose?: () => void;
}

/**
 * Persistent queue player that steps consecutively through recordings or saved
 * intervals in the current view without interrupting playback during route changes.
 */
export function ContinuousPlayer({
  tracks,
  initialIndex = 0,
  onClose,
}: ContinuousPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [index, setIndex] = useState(initialIndex);
  const [playing, setPlaying] = useState(false);

  const current = tracks[index];

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !current?.audioUrl) return;
    el.src = current.audioUrl;
    el.currentTime = current.startSec ?? 0;
    if (playing) {
      void el.play().catch(() => setPlaying(false));
    }
  }, [index, current, playing]);

  if (tracks.length === 0 || !current) return null;

  const advance = (delta: number) => {
    setIndex((prev) => (prev + delta + tracks.length) % tracks.length);
  };

  const toggle = () => {
    const el = audioRef.current;
    if (!el || !current.audioUrl) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,520px)] rounded-full border border-[var(--ara-hairline-hi)] bg-[var(--ara-surface)] px-4 py-2 shadow-lg flex items-center gap-3">
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          const el = audioRef.current;
          if (!el || !current.endSec) return;
          if (el.currentTime >= current.endSec) {
            if (index + 1 < tracks.length) {
              advance(1);
            } else {
              el.pause();
              setPlaying(false);
            }
          }
        }}
        onEnded={() => {
          if (index + 1 < tracks.length) advance(1);
          else setPlaying(false);
        }}
        className="hidden"
      />
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => advance(-1)}
          aria-label="Previous recording"
          className="p-1 text-muted-foreground hover:text-foreground"
        >
          <SkipBack size={14} />
        </button>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause queue" : "Play queue"}
          className="p-1.5 rounded-full bg-foreground text-background hover:opacity-90"
        >
          {playing ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <button
          type="button"
          onClick={() => advance(1)}
          aria-label="Next recording"
          className="p-1 text-muted-foreground hover:text-foreground"
        >
          <SkipForward size={14} />
        </button>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground truncate">{current.title}</p>
        <p className="text-[10px] font-mono-meta text-muted-foreground">
          {index + 1} / {tracks.length}
          {current.startSec !== undefined && current.endSec !== undefined
            ? ` · ${Math.round(current.startSec)}s–${Math.round(current.endSec)}s`
            : ""}
        </p>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={() => {
            audioRef.current?.pause();
            setPlaying(false);
            onClose();
          }}
          aria-label="Close player"
          className="p-1 text-muted-foreground hover:text-foreground"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
