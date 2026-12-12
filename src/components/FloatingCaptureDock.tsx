import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Mic, Plus, Square, X } from "lucide-react";
import { toast } from "sonner";
import { formatDuration } from "@/data/artworks";
import { addArtwork } from "@/data/artworkStore";
import { buildSparkInput } from "@/lib/capture";
import { requestPersistentStorage } from "@/lib/db";
import { storeMediaBlob } from "@/lib/media";
import { useAudioQueue } from "@/context/AudioQueueContext";
import { OrganicWaveform, downsampleWaveformPeaks } from "./OrganicWaveform";

const MAX_SPARK_SECONDS = 20;

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return undefined;
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  return undefined;
}

interface FloatingCaptureDockProps {
  onOpenAddPiece: () => void;
  composerOpen?: boolean;
}

export function FloatingCaptureDock({ onOpenAddPiece, composerOpen = false }: FloatingCaptureDockProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { piece: queuePiece } = useAudioQueue();

  const [mode, setMode] = useState<"idle" | "requesting" | "recording" | "saving" | "error">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const samplesRef = useRef<number[]>([]);
  const startedAtRef = useRef(0);
  const startedIsoRef = useRef("");
  const tickRef = useRef<number | null>(null);
  const actionRef = useRef<"save" | "cancel">("save");
  const mountedRef = useRef(true);

  const cleanupAudio = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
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
      actionRef.current = "cancel";
      if (recorderRef.current && recorderRef.current.state === "recording") {
        try {
          recorderRef.current.stop();
        } catch {
          /* ignore */
        }
      }
      cleanupAudio();
    };
  }, [cleanupAudio]);

  const stopAndFinish = useCallback((action: "save" | "cancel") => {
    actionRef.current = action;
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") {
      if (action === "save") setMode("saving");
      rec.stop();
    } else {
      cleanupAudio();
      setMode("idle");
    }
  }, [cleanupAudio]);

  const startVoiceSpark = useCallback(async () => {
    if (mode !== "idle" && mode !== "error") return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorText("Audio recording is unavailable in this browser.");
      setMode("error");
      return;
    }

    setErrorText(null);
    setMode("requesting");
    samplesRef.current = [];

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      await audioCtx.resume();
      audioCtxRef.current = audioCtx;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        audioCtx.close().catch(() => {});
        return;
      }
      streamRef.current = stream;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      setAnalyserNode(analyser);

      const mimeType = pickRecorderMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000,
      });
      recorderRef.current = recorder;
      chunksRef.current = [];
      actionRef.current = "save";
      startedAtRef.current = performance.now();
      startedIsoRef.current = new Date().toISOString();
      setElapsed(0);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const intent = actionRef.current;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        const capturedSamples = samplesRef.current.slice();
        cleanupAudio();

        if (!mountedRef.current || intent === "cancel") {
          if (mountedRef.current) setMode("idle");
          return;
        }

        const durationSeconds = Math.max(
          1,
          Math.min(MAX_SPARK_SECONDS, Math.round((performance.now() - startedAtRef.current) / 1000)),
        );
        const type = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunks, { type });

        if (blob.size === 0) {
          setErrorText("Nothing was captured.");
          setMode("error");
          return;
        }

        try {
          const audioUrl = await storeMediaBlob(blob, "audio");
          const waveformPeaks = downsampleWaveformPeaks(capturedSamples, 60);
          const created = await addArtwork(
            buildSparkInput({
              title: "",
              drive: "",
              take: {
                audioUrl,
                durationSeconds,
                recordedAt: startedIsoRef.current,
                mimeType: type,
                waveformPeaks,
              },
              media: null,
              liveUrl: null,
            }),
          );
          requestPersistentStorage();
          if (!mountedRef.current) return;
          setMode("idle");
          toast.success("Voice spark saved", {
            action: {
              label: "Open",
              onClick: () => navigate(`/work/${created.id}`),
            },
          });
        } catch (err) {
          if (!mountedRef.current) return;
          setErrorText((err as Error).message || "Could not save spark.");
          setMode("error");
        }
      };

      recorder.start(250);
      setMode("recording");

      tickRef.current = window.setInterval(() => {
        const secs = (performance.now() - startedAtRef.current) / 1000;
        setElapsed(secs);
        if (secs >= MAX_SPARK_SECONDS) {
          stopAndFinish("save");
        }
      }, 150);
    } catch (err) {
      cleanupAudio();
      const name = (err as DOMException)?.name;
      setErrorText(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone permission was denied."
          : "Could not open microphone.",
      );
      setMode("error");
    }
  }, [cleanupAudio, mode, navigate, stopAndFinish]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (composerOpen) return;
      if (location.pathname.startsWith("/logs")) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      const key = e.key.toLowerCase();
      if (key === "s" && mode === "idle") {
        e.preventDefault();
        startVoiceSpark();
      } else if (key === "n" && mode === "idle") {
        e.preventDefault();
        onOpenAddPiece();
      } else if (key === "escape" && mode === "recording") {
        e.preventDefault();
        stopAndFinish("cancel");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [composerOpen, location.pathname, mode, onOpenAddPiece, startVoiceSpark, stopAndFinish]);

  if (location.pathname.startsWith("/logs")) return null;

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 z-40 px-4 w-full max-w-md pointer-events-none transition-[bottom] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        queuePiece ? "bottom-20" : "bottom-6"
      }`}
    >
      <div className="pointer-events-auto mx-auto w-fit max-w-full rounded-full backdrop-blur-md bg-[#131311]/85 text-[#ECEAE4] border border-[rgba(236,234,228,0.08)] shadow-2xl px-2 py-1.5">
        {mode === "idle" && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={startVoiceSpark}
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs text-[#ECEAE4]/85 hover:text-[#ECEAE4] hover:bg-[#1A1A17] transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]"
            >
              <Mic size={13} className="text-[#C85A3F]" aria-hidden />
              <span>Voice spark</span>
              <kbd className="hidden sm:inline font-mono-meta text-[10px] text-[#6E6B64]">S</kbd>
            </button>

            <span className="h-4 w-px bg-[rgba(236,234,228,0.08)]" aria-hidden />

            <button
              type="button"
              onClick={onOpenAddPiece}
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs text-[#ECEAE4] bg-[#ECEAE4]/10 hover:bg-[#ECEAE4]/15 transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]"
            >
              <Plus size={13} aria-hidden />
              <span>Add piece</span>
              <kbd className="hidden sm:inline font-mono-meta text-[10px] text-[#A3A098]">N</kbd>
            </button>
          </div>
        )}

        {mode === "requesting" && (
          <div className="flex items-center gap-3 px-4 py-2 text-xs text-[#A3A098]">
            <span>Opening microphone…</span>
            <button
              type="button"
              onClick={() => stopAndFinish("cancel")}
              className="text-[#ECEAE4]/70 hover:text-[#ECEAE4]"
            >
              Cancel
            </button>
          </div>
        )}

        {mode === "recording" && (
          <div className="flex items-center gap-3 px-3 py-1 min-w-[290px] sm:min-w-[360px]">
            <span className="inline-flex items-center gap-2 shrink-0">
              <span className="w-2 h-2 rounded-full bg-[#C85A3F] animate-pulse" aria-hidden />
              <span className="font-mono-meta text-[11px] text-[#ECEAE4]">
                {formatDuration(elapsed)}
              </span>
            </span>

            <div className="flex-1 min-w-[100px]">
              <OrganicWaveform
                mode="live"
                analyser={analyserNode}
                onLiveSample={(level) => samplesRef.current.push(level)}
                height={30}
                ariaLabel="Live microphone waveform"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => stopAndFinish("save")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#ECEAE4] text-[#0A0A09] px-3 py-1.5 text-xs font-medium hover:bg-[#ECEAE4]/90 transition-colors duration-150"
              >
                <Square size={10} fill="currentColor" aria-hidden />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => stopAndFinish("cancel")}
                aria-label="Cancel recording"
                className="rounded-full p-1.5 text-[#A3A098] hover:text-[#ECEAE4] transition-colors duration-150"
              >
                <X size={13} aria-hidden />
              </button>
            </div>
          </div>
        )}

        {mode === "saving" && (
          <div className="px-4 py-2 text-xs text-[#A3A098]">
            Saving voice spark…
          </div>
        )}

        {mode === "error" && (
          <div className="flex items-center gap-3 px-4 py-2 text-xs text-[#A3A098]">
            <span>{errorText}</span>
            <button
              type="button"
              onClick={() => {
                setErrorText(null);
                setMode("idle");
              }}
              className="text-[#ECEAE4] hover:opacity-80"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
