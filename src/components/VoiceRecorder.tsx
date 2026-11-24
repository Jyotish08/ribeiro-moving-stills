import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, RotateCcw, Check, MicOff, AlertCircle } from "lucide-react";
import { VoiceMemoPlayer } from "./VoiceMemoPlayer";
import { formatDuration } from "@/data/artworks";
import { blobToDataUrl } from "@/lib/media";

export interface RecordedTake {
  /** data: URL, safe to persist and to pass to VoiceMemoPlayer. */
  audioUrl: string;
  durationSeconds: number;
  /** ISO timestamp of when recording started. */
  recordedAt: string;
  mimeType: string;
}

interface VoiceRecorderProps {
  onConfirm: (take: RecordedTake) => void;
  onCancel?: () => void;
  confirmLabel?: string;
  /** Recording stops automatically after this many seconds (keeps storage small). */
  maxSeconds?: number;
}

type RecorderState = "idle" | "requesting" | "recording" | "preview" | "permission-denied" | "unsupported" | "error";

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return undefined;
  return MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t));
}

function isSupported() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export function VoiceRecorder({ onConfirm, onCancel, confirmLabel = "Use this take", maxSeconds = 180 }: VoiceRecorderProps) {
  const [state, setState] = useState<RecorderState>(() => (isSupported() ? "idle" : "unsupported"));
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<RecordedTake | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const tickRef = useRef<number>();

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(
    () => () => {
      window.clearInterval(tickRef.current);
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      stopStream();
    },
    [],
  );

  const stop = useCallback(() => {
    window.clearInterval(tickRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const start = async () => {
    setState("requesting");
    setTake(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = (err as DOMException)?.name;
      setState(name === "NotAllowedError" || name === "SecurityError" ? "permission-denied" : "error");
      return;
    }
    streamRef.current = stream;

    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
    recorderRef.current = recorder;
    chunksRef.current = [];
    const startedAtIso = new Date().toISOString();

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = async () => {
      stopStream();
      const durationSeconds = Math.max(1, Math.round((performance.now() - startedAtRef.current) / 1000));
      const type = recorder.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunksRef.current, { type });
      if (blob.size === 0) {
        setState("error");
        return;
      }
      try {
        const audioUrl = await blobToDataUrl(blob);
        setTake({ audioUrl, durationSeconds, recordedAt: startedAtIso, mimeType: type });
        setState("preview");
      } catch {
        setState("error");
      }
    };

    startedAtRef.current = performance.now();
    setElapsed(0);
    recorder.start(250);
    setState("recording");
    tickRef.current = window.setInterval(() => {
      const secs = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(secs);
      if (secs >= maxSeconds) stop();
    }, 200);
  };

  if (state === "unsupported") {
    return (
      <Notice icon={<MicOff size={22} strokeWidth={1.5} aria-hidden />} title="Recording isn't available here">
        This browser can't record audio. Try a recent version of Chrome, Edge, Firefox or Safari.
        {onCancel && <TextButton onClick={onCancel}>Close</TextButton>}
      </Notice>
    );
  }

  if (state === "permission-denied") {
    return (
      <Notice icon={<MicOff size={22} strokeWidth={1.5} aria-hidden />} title="Microphone access is blocked">
        Allow the microphone for this site in your browser's address bar or settings, then try again.
        <div className="flex gap-6">
          <TextButton onClick={start}>
            <RotateCcw size={14} aria-hidden /> Try again
          </TextButton>
          {onCancel && <TextButton onClick={onCancel}>Cancel</TextButton>}
        </div>
      </Notice>
    );
  }

  if (state === "error") {
    return (
      <Notice icon={<AlertCircle size={22} strokeWidth={1.5} className="text-destructive" aria-hidden />} title="Something went wrong">
        No microphone was found or the recording failed. Check your mic and try again.
        <div className="flex gap-6">
          <TextButton onClick={start}>
            <RotateCcw size={14} aria-hidden /> Try again
          </TextButton>
          {onCancel && <TextButton onClick={onCancel}>Cancel</TextButton>}
        </div>
      </Notice>
    );
  }

  if (state === "preview" && take) {
    return (
      <div className="space-y-4">
        <VoiceMemoPlayer
          seed={take.recordedAt}
          audioUrl={take.audioUrl}
          audioMeta={{ durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Just now, in the browser" }}
        />
        <div className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={() => onConfirm(take)}
            className="inline-flex items-center gap-2 bg-accent text-accent-foreground px-5 py-3 text-xs uppercase tracking-widest transition-transform duration-300 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Check size={14} aria-hidden /> {confirmLabel}
          </button>
          <TextButton onClick={start}>
            <RotateCcw size={14} aria-hidden /> Re-record
          </TextButton>
          {onCancel && <TextButton onClick={onCancel}>Cancel</TextButton>}
        </div>
      </div>
    );
  }

  const recording = state === "recording";
  return (
    <div className="border border-separator p-5 md:p-8">
      <div className="flex items-center gap-4 md:gap-6">
        <button
          type="button"
          onClick={recording ? stop : start}
          disabled={state === "requesting"}
          aria-label={recording ? "Stop recording" : "Start recording"}
          className="relative shrink-0 w-14 h-14 md:w-16 md:h-16 rounded-full bg-accent text-accent-foreground flex items-center justify-center transition-transform duration-300 hover:scale-105 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {recording && <span className="absolute inset-0 rounded-full bg-accent animate-ping opacity-40" aria-hidden />}
          {recording ? <Square size={18} fill="currentColor" className="relative" /> : <Mic size={22} className="relative" />}
        </button>

        <div className="flex-1 min-w-0 space-y-1" aria-live="polite">
          {recording ? (
            <>
              <p className="flex items-center gap-2 font-display text-lg">
                <span className="w-2 h-2 rounded-full bg-destructive animate-pulse" aria-hidden />
                Recording
                <span className="tabular-nums text-muted-foreground">{formatDuration(elapsed)}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                Say what you're feeling right now. Tap stop when you're done (max {formatDuration(maxSeconds)}).
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-lg">{state === "requesting" ? "Waiting for the microphone…" : "Record a voice memo"}</p>
              <p className="text-sm text-muted-foreground">Raw and unpolished is the point — your voice, right now.</p>
            </>
          )}
        </div>
      </div>
      {onCancel && !recording && (
        <div className="mt-5">
          <TextButton onClick={onCancel}>Cancel</TextButton>
        </div>
      )}
    </div>
  );
}

function Notice({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="border border-dashed border-separator p-6 md:p-8 flex items-start gap-4">
      <span className="text-muted-foreground shrink-0 mt-0.5">{icon}</span>
      <div className="space-y-3 text-sm text-muted-foreground">
        <p className="font-display text-lg text-foreground">{title}</p>
        {children}
      </div>
    </div>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-foreground hover-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}
