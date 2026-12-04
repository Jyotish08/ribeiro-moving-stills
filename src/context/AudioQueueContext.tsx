import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Artwork } from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";

interface AudioQueueState {
  queue: Artwork[];
  piece: Artwork | undefined;
  index: number;
  playing: boolean;
  current: number;
  duration: number;
  failed: string | null;
  startQueue: (pieces: Artwork[]) => void;
  closeQueue: () => void;
  toggle: () => void;
  previous: () => void;
  next: () => void;
}

const AudioQueueContext = createContext<AudioQueueState | null>(null);

/** Owns the one queue audio element outside every route and shelf. */
export function AudioQueueProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [queue, setQueue] = useState<Artwork[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const piece = queue[index];
  const resolvedAudioUrl = useResolvedMediaUrl(piece?.audioUrl);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !piece) return;
    setCurrent(0);
    setDuration(piece.audioMeta.durationSeconds);
    if (!resolvedAudioUrl) return;
    el.play().catch(() => setPlaying(false));
  }, [piece, resolvedAudioUrl]);

  const closeQueue = () => {
    audioRef.current?.pause();
    setQueue([]);
    setIndex(0);
    setPlaying(false);
    setFailed(null);
  };

  return (
    <AudioQueueContext.Provider value={{
      queue, piece, index, playing, current, duration, failed,
      startQueue: (pieces) => {
        const playable = pieces.filter((a) => Boolean(a.audioUrl));
        if (!playable.length) return;
        // New snapshots restart even when the same queue is selected again.
        setQueue(playable.map((a) => ({ ...a })));
        setIndex(0);
        setFailed(null);
      },
      closeQueue,
      toggle: () => {
        const el = audioRef.current;
        if (!el) return;
        if (el.paused) el.play().catch(() => setPlaying(false));
        else el.pause();
      },
      previous: () => setIndex((i) => Math.max(0, i - 1)),
      next: () => setIndex((i) => Math.min(queue.length - 1, i + 1)),
    }}>
      {children}
      <audio
        ref={audioRef}
        data-global-memo-audio
        src={resolvedAudioUrl}
        preload="auto"
        onPlay={() => { setPlaying(true); setFailed(null); }}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onEnded={() => index < queue.length - 1 ? setIndex((i) => i + 1) : setPlaying(false)}
        onError={() => {
          if (!piece) return;
          setFailed(piece.title);
          setPlaying(false);
          if (index < queue.length - 1) setIndex((i) => i + 1);
        }}
      />
    </AudioQueueContext.Provider>
  );
}

export function useAudioQueue() {
  const value = useContext(AudioQueueContext);
  if (!value) throw new Error("useAudioQueue requires AudioQueueProvider");
  return value;
}