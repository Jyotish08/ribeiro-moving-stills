import { useEffect, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";
import { cn } from "@/lib/utils";
import { useResolvedMediaUrl } from "@/lib/media";

interface ArchivalAudioPlayerProps {
  src: string;
  variant: "original" | "revisit";
  durationSeconds?: number;
  className?: string;
}

const SPEEDS = [1, 1.25, 1.5] as const;

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ArchivalAudioPlayer({
  src,
  variant,
  durationSeconds = 0,
  className,
}: ArchivalAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSeconds);
  const [speedIdx, setSpeedIdx] = useState(0);
  const resolvedSrc = useResolvedMediaUrl(src);

  const isOriginal = variant === "original";
  const accentColor = "hsl(var(--accent))";

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = SPEEDS[speedIdx];
  }, [speedIdx]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (el) el.currentTime = next;
  };

  const cycleSpeed = () => {
    setSpeedIdx((i) => (i + 1) % SPEEDS.length);
  };

  const total = duration > 0 ? duration : durationSeconds;

  return (
    <div className={cn("border border-separator bg-background p-3 space-y-2.5", className)}>
      <audio
        ref={audioRef}
        src={resolvedSrc}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 border border-separator bg-card",
            isOriginal ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {isOriginal ? "[•] LOCKED ORIGINAL CAPSULE" : "↝ REVISIT REFLECTION"}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatClock(currentTime)} / {formatClock(total)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause audio" : "Play audio"}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center border border-separator text-foreground hover:border-foreground transition-colors shrink-0"
        >
          {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
        </button>

        <input
          type="range"
          min={0}
          max={total || 1}
          step={0.1}
          value={currentTime}
          onChange={handleSeek}
          aria-label="Audio progress"
          className="flex-1 accent-current cursor-pointer h-2"
          style={{ accentColor }}
        />

        <button
          type="button"
          onClick={cycleSpeed}
          aria-label="Playback speed"
          className="min-h-[44px] px-2.5 border border-separator font-mono text-[11px] text-muted-foreground hover:text-foreground transition-colors shrink-0"
        >
          {SPEEDS[speedIdx]}x
        </button>
      </div>
    </div>
  );
}
