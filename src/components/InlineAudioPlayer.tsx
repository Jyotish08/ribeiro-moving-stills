import { useEffect, useRef, useState } from "react";
import { Lock, Pause, Play } from "lucide-react";
import { formatDuration } from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";

interface InlineAudioPlayerProps {
  src: string;
  durationSeconds: number;
  label?: string;
  original?: boolean;
  compact?: boolean;
}

export function InlineAudioPlayer({
  src,
  durationSeconds,
  label,
  original = false,
  compact = false,
}: InlineAudioPlayerProps) {
  const resolved = useResolvedMediaUrl(src);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setProgress(0);
  }, [resolved]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => setPlaying(false));
    else audio.pause();
  };

  return (
    <div className={`flex min-w-0 items-center ${compact ? "gap-2.5" : "gap-3.5"}`}>
      <audio
        ref={audioRef}
        src={resolved}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
        }}
      />
      <button
        type="button"
        onClick={toggle}
        className={`grid shrink-0 place-items-center rounded-full transition-colors ${
          compact ? "h-8 w-8" : "h-10 w-10"
        } ${playing ? "bg-accent text-accent-foreground" : "bg-white/[0.07] text-foreground hover:bg-white/[0.11]"}`}
        aria-label={playing ? `Pause ${label || "voice note"}` : `Play ${label || "voice note"}`}
      >
        {playing ? <Pause size={compact ? 13 : 15} fill="currentColor" aria-hidden /> : <Play size={compact ? 13 : 15} fill="currentColor" aria-hidden />}
      </button>
      <div className="min-w-[72px] flex-1">
        <div className="h-px overflow-hidden bg-white/15">
          <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
        {formatDuration(durationSeconds)}
      </span>
      {original && (
        <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
          <Lock size={11} aria-hidden /> Original
        </span>
      )}
    </div>
  );
}
