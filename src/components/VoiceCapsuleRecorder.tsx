import { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload, RotateCcw, AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { storeMediaBlob, useResolvedMediaUrl } from "@/lib/media";
import type { RecordedTake } from "./VoiceRecorder";

export type RecorderState =
  | "idle"
  | "requesting_mic"
  | "recording"
  | "recorded"
  | "error_permission_denied"
  | "error_no_device"
  | "error_hardware";

const MAX_SECONDS = 20;
const BAR_COUNT = 16;

interface VoiceCapsuleRecorderProps {
  take: RecordedTake | null;
  onTakeChange: (take: RecordedTake | null) => void;
  onSkipVoice?: () => void;
  compact?: boolean;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.min(MAX_SECONDS, Math.floor(sec)));
  return `00:${String(s).padStart(2, "0")}`;
}

export function VoiceCapsuleRecorder({
  take,
  onTakeChange,
  onSkipVoice,
  compact = false,
}: VoiceCapsuleRecorderProps) {
  const [state, setState] = useState<RecorderState>(take ? "recorded" : "idle");
  const [elapsed, setElapsed] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(0.1));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const resolvedTakeUrl = useResolvedMediaUrl(take?.audioUrl);

  const cleanupAudio = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => cleanupAudio();
  }, []);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const startRecording = async () => {
    setErrorMessage(null);
    setSkipped(false);
    setState("requesting_mic");

    if (!navigator.mediaDevices?.getUserMedia) {
      setState("error_no_device");
      setErrorMessage("Browser audio recording is not supported in this context.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Web Audio API AnalyserNode for 16-bar live meter
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        analyser.getByteFrequencyData(dataArray);
        const nextBars = Array.from({ length: BAR_COUNT }, (_, i) => {
          const val = dataArray[i % dataArray.length] ?? 0;
          return Math.max(0.12, val / 255);
        });
        setBars(nextBars);
        rafRef.current = requestAnimationFrame(updateMeter);
      };
      rafRef.current = requestAnimationFrame(updateMeter);

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      const startedAt = Date.now();
      setElapsed(0);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const durationSeconds = Math.max(1, Math.min(MAX_SECONDS, Math.round((Date.now() - startedAt) / 1000)));
        const chunks = chunksRef.current;
        chunksRef.current = [];
        cleanupAudio();
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          const audioUrl = await storeMediaBlob(blob, "audio");
          onTakeChange({
            audioUrl,
            durationSeconds,
            recordedAt: new Date().toISOString(),
            mimeType: blob.type || "audio/webm",
          });
          setState("recorded");
        } catch (err) {
          setState("error_hardware");
          setErrorMessage((err as Error).message || "Failed to encode recorded audio.");
        }
      };

      recorder.start();
      setState("recording");

      timerRef.current = window.setInterval(() => {
        const sec = (Date.now() - startedAt) / 1000;
        setElapsed(sec);
        if (sec >= MAX_SECONDS) {
          stopRecording();
        }
      }, 200);
    } catch (err) {
      cleanupAudio();
      const name = (err as Error)?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setState("error_permission_denied");
        setErrorMessage("Microphone permission was blocked. Enable mic access in your browser site settings, or upload an audio file below.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setState("error_no_device");
        setErrorMessage("No microphone was detected on this device. Connect a mic or upload an audio file below.");
      } else {
        setState("error_hardware");
        setErrorMessage((err as Error)?.message || "Could not access audio hardware.");
      }
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMessage(null);
    setSkipped(false);
    try {
      const audioUrl = await storeMediaBlob(file, "audio");
      onTakeChange({
        audioUrl,
        durationSeconds: 15,
        recordedAt: new Date().toISOString(),
        mimeType: file.type || "audio/mpeg",
      });
      setState("recorded");
    } catch (err) {
      setState("error_hardware");
      setErrorMessage((err as Error).message || "Could not read audio file.");
    }
  };

  const handleReset = () => {
    cleanupAudio();
    onTakeChange(null);
    setElapsed(0);
    setErrorMessage(null);
    setSkipped(false);
    setState("idle");
  };

  const handleContinueWithoutVoice = () => {
    cleanupAudio();
    onTakeChange(null);
    setSkipped(true);
    setState("idle");
    onSkipVoice?.();
  };

  const isError =
    state === "error_permission_denied" ||
    state === "error_no_device" ||
    state === "error_hardware";

  return (
    <div className={compact ? "space-y-3" : "border border-separator p-4 space-y-4"}>
      <input
        ref={fileRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          handleFileUpload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {state === "recording" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-widest text-foreground flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-accent animate-pulse" aria-hidden />
              Recording
            </span>
            <span className="font-mono text-xs tabular-nums text-foreground">
              {formatClock(elapsed)} / 00:{MAX_SECONDS}
            </span>
          </div>

          {/* 16-bar AnalyserNode level meter */}
          <div className="flex items-end gap-1 h-10 px-1" aria-label="Audio level meter">
            {bars.map((v, i) => (
              <div
                key={i}
                className="flex-1 bg-accent transition-all duration-75"
                style={{ height: `${Math.round(v * 100)}%` }}
              />
            ))}
          </div>

          <Button
            type="button"
            onClick={stopRecording}
            className="w-full rounded-none bg-foreground text-background border-foreground text-xs uppercase tracking-widest py-2.5"
          >
            <Square size={13} className="mr-2" aria-hidden /> Stop & Lock Capsule
          </Button>
        </div>
      )}

      {state === "requesting_mic" && (
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground py-2">
          Requesting microphone access…
        </p>
      )}

      {state === "recorded" && take && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs uppercase tracking-widest text-foreground flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-accent" aria-hidden /> Voice Capsule Ready ({take.durationSeconds}s)
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground"
            >
              <RotateCcw size={12} aria-hidden /> Re-record
            </button>
          </div>
          <audio src={resolvedTakeUrl} controls className="w-full h-9" />
        </div>
      )}

      {(state === "idle" || isError) && (
        <div className="space-y-3">
          {isError && errorMessage && (
            <div className={`flex items-start gap-2 text-xs p-3 ${compact ? "border border-white/10 text-muted-foreground" : "text-destructive border border-destructive/40"}`}>
              <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden />
              <span>{errorMessage}</span>
            </div>
          )}

          {skipped && (
            <p className="text-xs text-muted-foreground">
              Text-only mode selected. You can still record or upload a voice capsule anytime before locking.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              onClick={startRecording}
              className={compact ? "rounded-full bg-foreground text-background hover:bg-foreground/90" : "rounded-none text-xs uppercase tracking-widest"}
            >
              <Mic size={13} className="mr-2" aria-hidden /> {compact ? "Start recording" : "Record 20s Capsule"}
            </Button>

            {!compact && (
              <Button
                type="button"
                variant="outline"
                onClick={() => fileRef.current?.click()}
                className="rounded-none border-separator text-xs uppercase tracking-widest"
              >
                <Upload size={13} className="mr-2" aria-hidden /> Upload Audio (.mp3 / .wav / .m4a)
              </Button>
            )}
          </div>

          {!compact && (
            <button
              type="button"
              onClick={handleContinueWithoutVoice}
              className="text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground underline underline-offset-4"
            >
              Continue Without Voice (Text Saved)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
