import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, MicOff, RotateCcw, AlertCircle, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatArtworkDate,
  formatDuration,
  formatRecordedTime,
  type AudioMeta,
} from "@/data/artworks";
import { formatSealDate, isMemoSealed } from "@/data/resurface";
import { useResolvedMediaUrl } from "@/lib/media";

interface VoiceMemoPlayerProps {
  /** Used to give each memo its own (decorative) waveform shape. */
  seed: string;
  audioUrl: string | null;
  audioMeta: AudioMeta;
  /** Optional ISO date string; if in the future, playback is time-locked. */
  sealedUntil?: string;
  /** "compact" is used for revisit notes in the timeline. */
  size?: "default" | "compact";
  /** Names this memo for screen readers when several are on a page. */
  label?: string;
}

const BAR_COUNT = 64;

/** Deterministic pseudo-waveform so each memo looks distinct. */
function useWaveform(seed: string) {
  return useMemo(() => {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    const bars: number[] = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const noise = ((h >>> 0) % 1000) / 1000;
      const envelope = 0.55 + 0.45 * Math.sin((i / BAR_COUNT) * Math.PI);
      bars.push(Math.max(0.12, noise * envelope));
    }
    return bars;
  }, [seed]);
}

type Status = "ready" | "playing" | "paused" | "error";

export function VoiceMemoPlayer({ seed, audioUrl, audioMeta, sealedUntil, size = "default", label = "voice memo" }: VoiceMemoPlayerProps) {
  const compact = size === "compact";
  const audioRef = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<Status>("ready");
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(audioMeta.durationSeconds);
  const bars = useWaveform(seed);
  const { sealed, daysRemaining } = isMemoSealed({ sealedUntil });
  const resolvedAudioUrl = useResolvedMediaUrl(audioUrl);

  useEffect(() => {
    setStatus("ready");
    setCurrent(0);
    setDuration(audioMeta.durationSeconds);
  }, [audioUrl, audioMeta.durationSeconds]);

  const recordedLine = (
    <p className="text-label">
      Recorded {formatArtworkDate(audioMeta.recordedAt, "long")} · {formatRecordedTime(audioMeta.recordedAt)}
      {audioMeta.recordedOn ? ` · ${audioMeta.recordedOn}` : ""}
    </p>
  );

  // Fallback: nothing was ever recorded for this piece.
  if (!audioUrl) {
    return (
      <div className="border border-dashed border-separator p-6 md:p-8 flex items-start gap-4">
        <MicOff size={22} strokeWidth={1.5} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden />
        <div className="space-y-2">
          <p className="font-display text-lg">No voice memo for this piece</p>
          <p className="text-sm text-muted-foreground">
            {audioMeta.missingReason ?? "Nothing was recorded when this was made."}
          </p>
        </div>
      </div>
    );
  }

  // Time-locked: audio stays sealed until the unlock date.
  if (sealed && sealedUntil) {
    return (
      <div
        className={cn("border border-separator", compact ? "p-4 space-y-3" : "p-5 md:p-8 space-y-5")}
        aria-label={`Sealed ${label}`}
      >
        <div className={cn("flex items-center", compact ? "gap-4" : "gap-4 md:gap-6")}>
          <div
            aria-hidden
            className={cn(
              "shrink-0 rounded-full border border-separator text-muted-foreground flex items-center justify-center",
              compact ? "w-10 h-10" : "w-14 h-14 md:w-16 md:h-16",
            )}
          >
            <Lock size={compact ? 15 : 20} strokeWidth={1.5} />
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            <div className={cn("flex items-center gap-[2px]", compact ? "h-7" : "h-12")} aria-hidden>
              {bars.map((b, i) => (
                <span
                  key={i}
                  className="flex-1 bg-muted-foreground/20"
                  style={{ height: `${b * 100}%` }}
                />
              ))}
            </div>
            <p className="font-serif italic text-sm text-muted-foreground">
              Sealed until {formatSealDate(sealedUntil)} — {daysRemaining} {daysRemaining === 1 ? "day" : "days"} left
            </p>
          </div>
        </div>

        {recordedLine}
      </div>
    );
  }

  const progress = duration > 0 ? Math.min(1, current / duration) : 0;

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setStatus("error");
      }
    } else {
      el.pause();
    }
  };

  const seekTo = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    el.currentTime = Math.max(0, Math.min(1, ratio)) * duration;
    setCurrent(el.currentTime);
  };

  const retry = () => {
    setStatus("ready");
    audioRef.current?.load();
  };

  return (
    <div className={cn("border border-separator", compact ? "p-4 space-y-3" : "p-5 md:p-8 space-y-5")}>
      <audio
        ref={audioRef}
        src={resolvedAudioUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onPlay={() => setStatus("playing")}
        onPause={() => setStatus((s) => (s === "error" ? s : "paused"))}
        onEnded={() => {
          setStatus("paused");
          setCurrent(0);
        }}
        onError={() => setStatus("error")}
      />

      {status === "error" ? (
        <div className="flex items-start gap-4">
          <AlertCircle size={22} strokeWidth={1.5} className="text-destructive shrink-0 mt-0.5" aria-hidden />
          <div className="space-y-3">
            <p className="font-display text-lg">This memo couldn't be loaded</p>
            <p className="text-sm text-muted-foreground">
              The recording exists but the file didn't play. Check your connection and try again.
            </p>
            <button
              onClick={retry}
              className="inline-flex items-center gap-2 text-xs uppercase tracking-widest hover-highlight"
            >
              <RotateCcw size={14} aria-hidden /> Try again
            </button>
          </div>
        </div>
      ) : (
        <div className={cn("flex items-center", compact ? "gap-4" : "gap-4 md:gap-6")}>
          <button
            onClick={toggle}
            aria-label={status === "playing" ? `Pause ${label}` : `Play ${label}`}
            className={cn(
              "shrink-0 rounded-full",
              compact ? "w-10 h-10" : "w-14 h-14 md:w-16 md:h-16",
              "bg-accent text-accent-foreground flex items-center justify-center transition-transform duration-300 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
          >
            {status === "playing" ? (
              <Pause size={compact ? 16 : 22} fill="currentColor" />
            ) : (
              <Play size={compact ? 16 : 22} fill="currentColor" className="ml-0.5" />
            )}
          </button>

          <div className="flex-1 min-w-0 space-y-2">
            <div
              role="slider"
              tabIndex={0}
              aria-label={`${label} position`}
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(current)}
              aria-valuetext={`${formatDuration(current)} of ${formatDuration(duration)}`}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                seekTo((e.clientX - rect.left) / rect.width);
              }}
              onKeyDown={(e) => {
                if (!duration) return;
                if (e.key === "ArrowRight") seekTo((current + 5) / duration);
                if (e.key === "ArrowLeft") seekTo((current - 5) / duration);
              }}
              className={cn(
                "flex items-center gap-[2px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                compact ? "h-7" : "h-12",
              )}
            >
              {bars.map((b, i) => {
                const played = i / BAR_COUNT < progress;
                return (
                  <span
                    key={i}
                    className={cn(
                      "flex-1 transition-colors duration-150",
                      played ? "bg-accent" : "bg-muted-foreground/40",
                      status === "playing" && played && "opacity-90",
                    )}
                    style={{ height: `${b * 100}%` }}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
              <span>{formatDuration(current)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
          </div>
        </div>
      )}

      {recordedLine}
    </div>
  );
}
