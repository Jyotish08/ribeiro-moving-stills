import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, RotateCcw, Check, MicOff, AlertCircle, Lock } from "lucide-react";
import { VoiceMemoPlayer } from "./VoiceMemoPlayer";
import { OrganicWaveform, downsampleWaveformPeaks } from "./OrganicWaveform";
import { formatDuration } from "@/data/artworks";
import { storeMediaBlob } from "@/lib/media";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

export interface RecordedTake {
  audioUrl: string;
  durationSeconds: number;
  recordedAt: string;
  mimeType: string;
  sealedUntil?: string;
  waveformPeaks?: number[];
}

type SealPreset = "30d" | "6m" | "1y" | "custom";

function formatLocalIsoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addPresetDate(preset: Exclude<SealPreset, "custom">, now = new Date()): string {
  const d = new Date(now);
  if (preset === "30d") d.setDate(d.getDate() + 30);
  else if (preset === "6m") d.setMonth(d.getMonth() + 6);
  else d.setFullYear(d.getFullYear() + 1);
  return formatLocalIsoDate(d);
}

interface VoiceRecorderProps {
  onConfirm: (take: RecordedTake) => void;
  onCancel?: () => void;
  confirmLabel?: string;
  maxSeconds?: number;
  quickCapture?: boolean;
  onBusyChange?: (busy: boolean) => void;
}

type RecorderState = "idle" | "requesting" | "recording" | "preview" | "permission-denied" | "unsupported" | "error";

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return undefined;
  return MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t));
}

function isSupported() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export function VoiceRecorder({
  onConfirm,
  onCancel,
  confirmLabel = "Use this take",
  maxSeconds = 180,
  quickCapture = false,
  onBusyChange,
}: VoiceRecorderProps) {
  const [state, setState] = useState<RecorderState>(() => (isSupported() ? "idle" : "unsupported"));
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [sealEnabled, setSealEnabled] = useState(false);
  const [sealPreset, setSealPreset] = useState<SealPreset>("30d");
  const [customSealDate, setCustomSealDate] = useState(() => addPresetDate("30d"));
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const samplesRef = useRef<number[]>([]);
  const startedAtRef = useRef(0);
  const tickRef = useRef<number>();
  const mountedRef = useRef(true);
  const pointerRef = useRef<{ started: number; starting: boolean } | null>(null);
  const stopRequestedRef = useRef(false);

  useEffect(() => {
    onBusyChange?.(state === "requesting" || state === "recording");
  }, [state, onBusyChange]);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAnalyserNode(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearInterval(tickRef.current);
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      chunksRef.current = [];
      stopStream();
    };
  }, [stopStream]);

  const stop = useCallback(() => {
    window.clearInterval(tickRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const start = async () => {
    stopRequestedRef.current = false;
    setState("requesting");
    setTake(null);
    setSealEnabled(false);
    samplesRef.current = [];

    let stream: MediaStream;
    let audioCtx: AudioContext | null = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        await audioCtx.resume();
        audioCtxRef.current = audioCtx;
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      stopStream();
      const name = (err as DOMException)?.name;
      setState(name === "NotAllowedError" || name === "SecurityError" ? "permission-denied" : "error");
      return;
    }
    if (!mountedRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      audioCtx?.close().catch(() => {});
      return;
    }
    streamRef.current = stream;

    if (audioCtx) {
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      setAnalyserNode(analyser);
    }

    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
    recorderRef.current = recorder;
    chunksRef.current = [];
    const startedAtIso = new Date().toISOString();

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = async () => {
      const samples = samplesRef.current.slice();
      stopStream();
      const chunks = chunksRef.current;
      chunksRef.current = [];
      if (!mountedRef.current) return;
      setState("requesting");
      const durationSeconds = Math.max(1, Math.round((performance.now() - startedAtRef.current) / 1000));
      const type = recorder.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunks, { type });
      if (blob.size === 0) {
        setState("error");
        return;
      }
      try {
        const audioUrl = await storeMediaBlob(blob, "audio");
        if (!mountedRef.current) return;
        const recordedTake: RecordedTake = {
          audioUrl,
          durationSeconds,
          recordedAt: startedAtIso,
          mimeType: type,
          waveformPeaks: downsampleWaveformPeaks(samples, 60),
        };
        setTake(recordedTake);
        setState("preview");
        if (quickCapture) onConfirm(recordedTake);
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
    if (stopRequestedRef.current) stop();
  };

  if (state === "unsupported") {
    return (
      <Notice icon={<MicOff size={20} strokeWidth={1.5} aria-hidden />} title="Recording isn't available here">
        This browser can't record audio. Try a recent version of Chrome, Edge, Firefox or Safari.
        {onCancel && <TextButton onClick={onCancel}>Close</TextButton>}
      </Notice>
    );
  }

  if (state === "permission-denied") {
    return (
      <Notice icon={<MicOff size={20} strokeWidth={1.5} aria-hidden />} title="Microphone access is blocked">
        Allow the microphone for this site in your browser settings, then try again.
        <div className="flex gap-6">
          <TextButton onClick={start}>
            <RotateCcw size={13} aria-hidden /> Try again
          </TextButton>
          {onCancel && <TextButton onClick={onCancel}>Cancel</TextButton>}
        </div>
      </Notice>
    );
  }

  if (state === "error") {
    return (
      <Notice icon={<AlertCircle size={20} strokeWidth={1.5} className="text-destructive" aria-hidden />} title="Something went wrong">
        No microphone was found or the recording failed. Check your mic and try again.
        <div className="flex gap-6">
          <TextButton onClick={start}>
            <RotateCcw size={13} aria-hidden /> Try again
          </TextButton>
          {onCancel && <TextButton onClick={onCancel}>Cancel</TextButton>}
        </div>
      </Notice>
    );
  }

  if (state === "preview" && take) {
    const resolvedSealUntil = sealEnabled
      ? sealPreset === "custom"
        ? customSealDate || undefined
        : addPresetDate(sealPreset)
      : undefined;
    const minCustomDate = (() => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      return formatLocalIsoDate(tomorrow);
    })();

    return (
      <div className="space-y-4">
        <VoiceMemoPlayer
          seed={take.recordedAt}
          audioUrl={take.audioUrl}
          peaks={take.waveformPeaks}
          audioMeta={{ durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Just now" }}
        />

        {!quickCapture && (
          <div className="rounded-md border border-[var(--ara-hairline)] px-4 py-3 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                role="switch"
                aria-checked={sealEnabled}
                onClick={() => setSealEnabled((v) => !v)}
                className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <Lock size={13} aria-hidden />
                <span>Seal until…</span>
              </button>
              {sealEnabled && resolvedSealUntil && (
                <span className="font-mono-meta text-xs text-muted-foreground">{resolvedSealUntil}</span>
              )}
            </div>

            {sealEnabled && (
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "30d", label: "30 days" },
                    { id: "6m", label: "6 months" },
                    { id: "1y", label: "1 year" },
                    { id: "custom", label: "Custom date" },
                  ] as const
                ).map((opt) => {
                  const active = sealPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSealPreset(opt.id)}
                      className={cn(
                        "text-xs px-2.5 py-1 rounded border transition-colors",
                        active
                          ? "bg-foreground text-background border-foreground"
                          : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                {sealPreset === "custom" && (
                  <input
                    type="date"
                    aria-label="Seal unlock date"
                    min={minCustomDate}
                    value={customSealDate}
                    onChange={(e) => setCustomSealDate(e.target.value)}
                    className="bg-transparent border-b border-[var(--ara-hairline)] py-1 text-xs text-foreground focus:outline-none"
                  />
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-5">
          {!quickCapture && (
            <button
              type="button"
              onClick={() => onConfirm(resolvedSealUntil ? { ...take, sealedUntil: resolvedSealUntil } : take)}
              className="inline-flex items-center gap-2 rounded-md bg-foreground text-background px-4 py-2.5 text-xs font-medium hover:bg-foreground/90 transition-colors duration-150"
            >
              <Check size={14} aria-hidden /> {confirmLabel}
            </button>
          )}
          <TextButton onClick={start}>
            <RotateCcw size={13} aria-hidden /> Re-record
          </TextButton>
          {onCancel && <TextButton onClick={onCancel}>Cancel</TextButton>}
        </div>
      </div>
    );
  }

  const recording = state === "recording";
  if (quickCapture) {
    return (
      <div className="flex flex-col items-center gap-5 py-5" aria-live="polite">
        <Button
          type="button"
          disabled={state === "requesting"}
          aria-label={recording ? "Stop recording" : "Hold or tap to speak"}
          className={cn(
            "w-36 h-36 sm:w-44 sm:h-44 shrink-0 rounded-full [&_svg]:size-10 touch-none select-none transition-colors",
            recording
              ? "bg-[#C85A3F] text-[#ECEAE4] border-[#C85A3F]"
              : "bg-card border border-[var(--ara-hairline-hi)] text-foreground hover:bg-foreground hover:text-background",
          )}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointerRef.current = { started: performance.now(), starting: !recording };
            if (recording) stop();
            else start();
          }}
          onPointerUp={() => {
            const gesture = pointerRef.current;
            pointerRef.current = null;
            if (gesture?.starting && performance.now() - gesture.started >= 350) {
              stopRequestedRef.current = true;
              stop();
            }
          }}
          onPointerCancel={() => {
            stopRequestedRef.current = true;
            pointerRef.current = null;
            stop();
          }}
          onClick={(e) => {
            if (e.detail === 0) {
              if (recording) stop();
              else start();
            }
          }}
        >
          {recording ? <Square fill="currentColor" aria-hidden /> : <Mic aria-hidden />}
        </Button>
        {recording && (
          <div className="w-full max-w-xs">
            <OrganicWaveform
              mode="live"
              analyser={analyserNode}
              onLiveSample={(level) => samplesRef.current.push(level)}
              height={36}
            />
          </div>
        )}
        <p className="font-mono-meta text-sm text-center text-muted-foreground">
          {recording ? `Recording · ${formatDuration(elapsed)}` : state === "requesting" ? "Preparing…" : "Hold or tap to speak"}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-md bg-card border border-[var(--ara-hairline)] p-5">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={recording ? stop : start}
          disabled={state === "requesting"}
          aria-label={recording ? "Stop recording" : "Start recording"}
          className={cn(
            "relative shrink-0 w-11 h-11 rounded-full flex items-center justify-center transition-colors duration-150 disabled:opacity-60",
            recording ? "bg-[#C85A3F] text-[#ECEAE4]" : "bg-foreground text-background hover:bg-foreground/90",
          )}
        >
          {recording ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
        </button>

        <div className="flex-1 min-w-0 space-y-2" aria-live="polite">
          {recording ? (
            <>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-foreground">
                  <span className="w-2 h-2 rounded-full bg-[#C85A3F] animate-pulse" aria-hidden />
                  <span>Recording</span>
                </span>
                <span className="font-mono-meta text-muted-foreground">{formatDuration(elapsed)}</span>
              </div>
              <OrganicWaveform
                mode="live"
                analyser={analyserNode}
                onLiveSample={(level) => samplesRef.current.push(level)}
                height={34}
              />
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-foreground">
                {state === "requesting" ? "Waiting for the microphone…" : "Record a voice note"}
              </p>
              <p className="text-xs text-muted-foreground">
                Unpolished is the point — your voice, right now.
              </p>
            </>
          )}
        </div>
      </div>
      {onCancel && !recording && (
        <div className="mt-4">
          <TextButton onClick={onCancel}>Cancel</TextButton>
        </div>
      )}
    </div>
  );
}

function Notice({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-[var(--ara-hairline)] p-5 flex items-start gap-3">
      <span className="text-muted-foreground shrink-0 mt-0.5">{icon}</span>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">{title}</p>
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
      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
    >
      {children}
    </button>
  );
}
