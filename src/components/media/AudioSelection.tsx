import { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Mic, Pause, Play, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AudioSelectionProps {
  audioUrl?: string;
  title?: string;
  durationSec?: number;
  initialTranscript?: string;
  onKeepPart: (selection: {
    startMs: number;
    endMs: number;
    excerpt?: string;
    label?: string;
  }) => Promise<void> | void;
  onTranscriptChange?: (transcript: string) => void;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function AudioSelection({
  audioUrl,
  title,
  durationSec = 60,
  initialTranscript = "",
  onKeepPart,
  onTranscriptChange,
}: AudioSelectionProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [totalMs, setTotalMs] = useState(Math.max(1000, Math.round(durationSec * 1000)));
  const [startMs, setStartMs] = useState(0);
  const [endMs, setEndMs] = useState(Math.min(15000, Math.round(durationSec * 1000)));
  const [playing, setPlaying] = useState(false);
  const [transcript, setTranscript] = useState(initialTranscript);
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    const win = window as unknown as Record<string, unknown>;
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    setTranscript(initialTranscript);
  }, [initialTranscript]);

  const togglePlaySelection = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    el.currentTime = startMs / 1000;
    void el.play();
    setPlaying(true);
  };

  const handleTimeUpdate = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.currentTime * 1000 >= endMs) {
      el.pause();
      setPlaying(false);
    }
  };

  const handleKeep = async () => {
    setSaving(true);
    try {
      await onKeepPart({
        startMs,
        endMs: Math.max(startMs + 500, endMs),
        excerpt: transcript.trim() || undefined,
        label: label.trim() || `${title || "Audio"} (${formatMs(startMs)}–${formatMs(endMs)})`,
      });
      setLabel("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <Scissors size={13} aria-hidden />
          Select audio part
        </span>
        <span className="text-[11px] font-mono-meta text-muted-foreground">
          {formatMs(startMs)} – {formatMs(endMs)} / {formatMs(totalMs)}
        </span>
      </div>

      {audioUrl ? (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              const ms = Math.round(d * 1000);
              setTotalMs(ms);
              setEndMs((prev) => Math.min(prev, ms));
            }
          }}
          onTimeUpdate={handleTimeUpdate}
          onEnded={() => setPlaying(false)}
          className="hidden"
        />
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Audio preview unavailable for this record. Original bytes remain preserved; you can still define a range or add a transcript note below.
        </p>
      )}

      {/* Non-destructive scrubbable range sliders */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="w-10 font-mono-meta">Start</span>
          <input
            type="range"
            min={0}
            max={Math.max(0, endMs - 500)}
            step={500}
            value={startMs}
            onChange={(e) => setStartMs(Number(e.target.value))}
            aria-label="Selection start time"
            className="flex-1 accent-foreground"
          />
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="w-10 font-mono-meta">End</span>
          <input
            type="range"
            min={Math.min(totalMs, startMs + 500)}
            max={totalMs}
            step={500}
            value={endMs}
            onChange={(e) => setEndMs(Number(e.target.value))}
            aria-label="Selection end time"
            className="flex-1 accent-foreground"
          />
        </div>
      </div>

      {/* Editable transcript + honest fallback notice */}
      <div className="space-y-1.5 pt-1 border-t border-[var(--ara-hairline)]">
        <div className="flex items-center justify-between text-[11px]">
          <label className="text-muted-foreground inline-flex items-center gap-1">
            <Mic size={11} aria-hidden />
            Transcript / note (optional)
          </label>
          <span className="text-[10px] font-mono-meta text-[var(--ara-ink-muted)]">
            {speechSupported
              ? "On-device browser speech available"
              : "Manual transcript fallback"}
          </span>
        </div>
        <textarea
          value={transcript}
          onChange={(e) => {
            setTranscript(e.target.value);
            onTranscriptChange?.(e.target.value);
          }}
          rows={2}
          placeholder="Type what was said in this segment so it stays searchable without touching the original recording…"
          className="w-full rounded border border-[var(--ara-hairline)] bg-background px-2.5 py-1.5 text-xs text-foreground resize-none"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Part label (optional)"
          className="flex-1 min-w-[140px] h-8 rounded border border-[var(--ara-hairline)] bg-background px-2.5 text-xs text-foreground"
        />
        {audioUrl && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={togglePlaySelection}
            className="h-8 text-xs border-[var(--ara-hairline)]"
          >
            {playing ? <Pause size={12} className="mr-1" /> : <Play size={12} className="mr-1" />}
            {playing ? "Pause" : "Preview"}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={() => void handleKeep()}
          className="h-8 text-xs"
        >
          <Bookmark size={12} className="mr-1" />
          Keep this part
        </Button>
      </div>
    </div>
  );
}
