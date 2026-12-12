import { useEffect, useRef, useState } from "react";
import { Lock, MicOff, Pause, Play, RotateCcw } from "lucide-react";
import { formatArtworkDate, formatDuration, formatRecordedTime, type AudioMeta } from "@/data/artworks";
import { formatSealDate, isMemoSealed } from "@/data/resurface";
import { useResolvedMediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";
import { OrganicWaveform } from "./OrganicWaveform";

interface InlineAudioPlayerProps {
  seed: string;
  audioUrl: string | null;
  audioMeta: AudioMeta;
  peaks?: number[];
  sealedUntil?: string;
  variant?: "original" | "revisit";
  compact?: boolean;
  label?: string;
  className?: string;
}

const SPEEDS = [1, 1.25, 1.5] as const;

export function InlineAudioPlayer({
  seed,
  audioUrl,
  audioMeta,
  peaks,
  sealedUntil,
  variant = "original",
  compact = false,
  label = "Voice memo",
  className,
}: InlineAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [errored, setErrored] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(audioMeta.durationSeconds);
  const [speedIdx, setSpeedIdx] = useState(0);

  const resolvedAudioUrl = useResolvedMediaUrl(audioUrl);
  const { sealed, daysRemaining } = isMemoSealed({ sealedUntil });

  useEffect(() => {
    setPlaying(false);
    setErrored(false);
    setCurrent(0);
    setDuration(audioMeta.durationSeconds);
  }, [audioUrl, audioMeta.durationSeconds]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[speedIdx];
    }
  }, [speedIdx]);

  if (!audioUrl) {
    return (
      <div
        className={cn(
          "rounded-md bg-card px-4 py-3.5 flex items-center gap-3 text-sm text-muted-foreground border border-[var(--ara-hairline)]",
          className,
        )}
      >
        <MicOff size={15} className="shrink-0 opacity-60" aria-hidden />
        <span>{audioMeta.missingReason || "No voice note recorded."}</span>
      </div>
    );
  }

  if (sealed && sealedUntil) {
    return (
      <div
        className={cn(
          "rounded-md bg-card px-4 py-3.5 space-y-2 border border-[var(--ara-hairline)]",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <Lock size={13} aria-hidden />
            <span>
              Sealed until {formatSealDate(sealedUntil)} ({daysRemaining} {daysRemaining === 1 ? "day" : "days"} left)
            </span>
          </span>
          <span className="font-mono-meta text-[11px] text-muted-foreground">
            {formatDuration(audioMeta.durationSeconds)}
          </span>
        </div>
        <div className="opacity-35 pointer-events-none">
          <OrganicWaveform mode="static" seed={seed} peaks={peaks} height={compact ? 28 : 36} />
        </div>
      </div>
    );
  }

  const total = duration > 0 ? duration : audioMeta.durationSeconds;
  const progress = total > 0 ? Math.min(1, current / total) : 0;

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setErrored(true);
      }
    } else {
      el.pause();
    }
  };

  const seekToRatio = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !total) return;
    const next = Math.max(0, Math.min(1, ratio)) * total;
    el.currentTime = next;
    setCurrent(next);
  };

  const stepSeek = (deltaSeconds: number) => {
    const el = audioRef.current;
    if (!el || !total) return;
    const next = Math.max(0, Math.min(total, current + deltaSeconds));
    el.currentTime = next;
    setCurrent(next);
  };

  const metadataLine = [
    audioMeta.recordedAt ? formatArtworkDate(audioMeta.recordedAt, "short") : "",
    audioMeta.recordedAt ? formatRecordedTime(audioMeta.recordedAt) : "",
    audioMeta.recordedOn || "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={cn(
        "rounded-md bg-card border border-[var(--ara-hairline)] transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        compact ? "px-3.5 py-3 space-y-2" : "px-4 py-3.5 space-y-2.5",
        className,
      )}
    >
      <audio
        ref={audioRef}
        src={resolvedAudioUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onError={() => setErrored(true)}
      />

      {errored ? (
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground py-1">
          <span>Could not load this recording.</span>
          <button
            type="button"
            onClick={() => {
              setErrored(false);
              audioRef.current?.load();
            }}
            className="inline-flex items-center gap-1.5 text-foreground hover:opacity-80"
          >
            <RotateCcw size={13} aria-hidden /> Retry
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? `Pause ${label}` : `Play ${label}`}
            className={cn(
              "shrink-0 rounded-full bg-foreground text-background flex items-center justify-center transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95",
              compact ? "w-8 h-8" : "w-9 h-9",
            )}
          >
            {playing ? (
              <Pause size={14} fill="currentColor" aria-hidden />
            ) : (
              <Play size={14} fill="currentColor" className="ml-0.5" aria-hidden />
            )}
          </button>

          <div className="flex-1 min-w-0">
            <OrganicWaveform
              mode="scrubbable"
              seed={seed}
              peaks={peaks}
              progress={progress}
              onSeek={seekToRatio}
              onStepSeek={stepSeek}
              height={compact ? 28 : 36}
              ariaLabel={`${label} waveform`}
            />
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <span className="font-mono-meta text-[11px] text-muted-foreground">
              {formatDuration(current)} / {formatDuration(total)}
            </span>
            <button
              type="button"
              onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}
              aria-label="Playback speed"
              className="font-mono-meta text-[11px] text-muted-foreground opacity-60 hover:opacity-100 transition-opacity duration-150 px-1.5 py-0.5 rounded border border-[var(--ara-hairline)]"
            >
              {SPEEDS[speedIdx]}x
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground/75">
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {variant === "original" && <Lock size={11} className="shrink-0 opacity-70" aria-hidden />}
          <span className="truncate">{metadataLine}</span>
        </span>
      </div>
    </div>
  );
}
