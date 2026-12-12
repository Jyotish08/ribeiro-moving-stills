import { useCallback, useEffect, useRef, useState } from "react";
import { Hash, Mic, Square, Upload, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatDuration, type Artwork, type MediaPreview } from "@/data/artworks";
import { addArtwork, canCreateEntry, currentMonthEra, type NewArtworkInput } from "@/data/artworkStore";
import { detectVisualMediaKind, normalizeLiveUrl, storeImageFile, storeMediaBlob, storeVideoWithPoster } from "@/lib/media";
import { requestPersistentStorage } from "@/lib/db";
import { OrganicWaveform, downsampleWaveformPeaks } from "./OrganicWaveform";

type MediaChoice =
  | { kind: "typographic" }
  | { kind: "image"; src: string; name: string }
  | { kind: "video"; src: string; poster: string; name: string };

interface ComposerTake {
  audioUrl: string;
  durationSeconds: number;
  recordedAt: string;
  waveformPeaks?: number[];
}

interface NewEntrySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (id: string) => void;
  initialStatus?: "piece" | "spark";
  parent?: Artwork;
}

const URL_REGEX = /(https?:\/\/[^\s]+)/i;

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return undefined;
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  return undefined;
}

export function NewEntrySheet({
  open,
  onOpenChange,
  onCreated,
  initialStatus = "piece",
  parent,
}: NewEntrySheetProps) {
  const [title, setTitle] = useState("");
  const [thought, setThought] = useState("");
  const [tagOpen, setTagOpen] = useState(false);
  const [emotionTag, setEmotionTag] = useState("");
  const [branchNote, setBranchNote] = useState("");
  const [media, setMedia] = useState<MediaChoice>({ kind: "typographic" });
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [extractedUrl, setExtractedUrl] = useState<string | null>(null);
  const [take, setTake] = useState<ComposerTake | null>(null);
  const [recState, setRecState] = useState<"idle" | "recording" | "error">("idle");
  const [recElapsed, setRecElapsed] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const samplesRef = useRef<number[]>([]);
  const tickRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const startedIsoRef = useRef("");

  const stopAudioHardware = useCallback(() => {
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

  const reset = useCallback(() => {
    stopAudioHardware();
    setTitle("");
    setThought("");
    setTagOpen(false);
    setEmotionTag("");
    setBranchNote("");
    setMedia({ kind: "typographic" });
    setMediaBusy(false);
    setMediaError(null);
    setExtractedUrl(null);
    setTake(null);
    setRecState("idle");
    setRecElapsed(0);
    setError(null);
  }, [stopAudioHardware]);

  useEffect(() => {
    if (!open) {
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
      stopAudioHardware();
      return;
    }
    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, stopAudioHardware]);

  useEffect(() => () => stopAudioHardware(), [stopAudioHardware]);

  const handleFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setMediaError(null);
    setMediaBusy(true);
    try {
      const kind = await detectVisualMediaKind(file);
      if (kind === "image") {
        setMedia({ kind: "image", src: await storeImageFile(file), name: file.name });
      } else {
        const { src, poster } = await storeVideoWithPoster(file);
        setMedia({ kind: "video", src, poster, name: file.name });
      }
    } catch (e) {
      setMediaError((e as Error).message);
    } finally {
      setMediaBusy(false);
    }
  }, []);

  // Global paste listener while composer is open: Cmd/Ctrl+V pastes clipboard images directly
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            return;
          }
        }
      }
      const pastedText = e.clipboardData?.getData("text/plain")?.trim() ?? "";
      const maybeUrl = normalizeLiveUrl(pastedText);
      if (maybeUrl && URL_REGEX.test(pastedText)) {
        setExtractedUrl(maybeUrl);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, handleFile]);

  const handleThoughtChange = (val: string) => {
    setThought(val);
    const match = val.match(URL_REGEX);
    if (match?.[1]) {
      const norm = normalizeLiveUrl(match[1]);
      if (norm) setExtractedUrl(norm);
    }
  };

  const toggleVoice = async () => {
    if (recState === "recording") {
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecState("error");
      return;
    }

    samplesRef.current = [];
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      await audioCtx.resume();
      audioCtxRef.current = audioCtx;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      setAnalyserNode(analyser);

      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000,
      });
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = performance.now();
      startedIsoRef.current = new Date().toISOString();
      setRecElapsed(0);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const chunks = chunksRef.current;
        chunksRef.current = [];
        const samples = samplesRef.current.slice();
        stopAudioHardware();
        const durationSeconds = Math.max(
          1,
          Math.min(20, Math.round((performance.now() - startedAtRef.current) / 1000)),
        );
        const type = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunks, { type });
        if (blob.size === 0) {
          setRecState("idle");
          return;
        }
        try {
          const audioUrl = await storeMediaBlob(blob, "audio");
          setTake({
            audioUrl,
            durationSeconds,
            recordedAt: startedIsoRef.current,
            waveformPeaks: downsampleWaveformPeaks(samples, 60),
          });
          setRecState("idle");
        } catch {
          setRecState("error");
        }
      };

      recorder.start(250);
      setRecState("recording");
      tickRef.current = window.setInterval(() => {
        const secs = (performance.now() - startedAtRef.current) / 1000;
        setRecElapsed(secs);
        if (secs >= 20 && recorder.state === "recording") {
          recorder.stop();
        }
      }, 150);
    } catch {
      stopAudioHardware();
      setRecState("error");
    }
  };

  const trimmedTitle = title.trim();
  const trimmedThought = thought.trim();
  const autoEra = currentMonthEra();
  const resolvedStatus: "piece" | "spark" =
    initialStatus === "spark" && !trimmedThought && media.kind === "typographic"
      ? "spark"
      : trimmedThought
        ? "piece"
        : "spark";
  const resolvedTag = emotionTag.trim() || (resolvedStatus === "piece" ? "Quiet" : "");

  const canSubmit =
    canCreateEntry({
      status: resolvedStatus,
      title: trimmedTitle,
      audioUrl: take?.audioUrl ?? null,
      eraLabel: autoEra,
      emotionTag: resolvedTag,
      initialDriveNote: trimmedThought,
    }) &&
    !mediaBusy &&
    recState !== "recording" &&
    !saving;

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSubmit) return;

    const hasVisual = media.kind !== "typographic";
    const alt = trimmedTitle || "Untitled piece";
    const mediaPreview: MediaPreview =
      media.kind === "image"
        ? { kind: "image", src: media.src, alt }
        : media.kind === "video"
          ? { kind: "video", src: media.src, poster: media.poster, alt }
          : { kind: "image", src: "/placeholder.svg", alt };

    const inferredMedium: Artwork["medium"] =
      media.kind === "video"
        ? "ai-video"
        : media.kind === "image"
          ? "traditional-digital"
          : extractedUrl
            ? "web-ui"
            : "traditional-digital";

    const now = new Date().toISOString();
    const input: NewArtworkInput = {
      status: resolvedStatus,
      hasVisualCover: hasVisual,
      ...(parent ? { parentId: parent.id, branchNote: branchNote.trim() || undefined } : {}),
      title: trimmedTitle || "Untitled Spark",
      medium: inferredMedium,
      eraLabel: autoEra,
      emotionTag: resolvedTag,
      initialDriveNote: trimmedThought,
      audioUrl: take?.audioUrl ?? null,
      ...(take?.waveformPeaks ? { waveformPeaks: take.waveformPeaks } : {}),
      audioMeta: take
        ? { durationSeconds: take.durationSeconds, recordedAt: take.recordedAt, recordedOn: "Studio composer" }
        : { durationSeconds: 0, recordedAt: now, missingReason: "No memo was recorded when this entry was added." },
      mediaPreview,
      ...(extractedUrl ? { liveUrl: extractedUrl } : {}),
    };

    setSaving(true);
    setError(null);
    try {
      const created = await addArtwork(input);
      requestPersistentStorage();
      reset();
      onOpenChange(false);
      onCreated?.(created.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg max-h-[96dvh] overflow-y-auto border-l border-[var(--ara-hairline)] bg-background p-6 md:p-10 flex flex-col justify-between"
      >
        <form
          onSubmit={submit}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          className="space-y-6 flex-1 flex flex-col"
        >
          <SheetHeader className="text-left space-y-1">
            <SheetTitle className="text-lg font-medium tracking-[-0.02em] text-foreground">
              {parent ? `New direction from ${parent.title}` : "Add to studio"}
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground font-mono-meta">
              {autoEra}
            </SheetDescription>
          </SheetHeader>

          {parent && (
            <input
              type="text"
              value={branchNote}
              onChange={(e) => setBranchNote(e.target.value)}
              placeholder="Why this direction?"
              className="w-full bg-transparent border-b border-[var(--ara-hairline)] py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-foreground/40"
            />
          )}

          {/* Optional borderless dropzone / paste preview */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFile(e.dataTransfer.files?.[0]);
            }}
            className="rounded-md bg-card/70 border border-dashed border-[var(--ara-hairline)] p-4 transition-colors duration-200 hover:border-[var(--ara-hairline-hi)]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              className="sr-only"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            {media.kind === "typographic" ? (
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>Drop an image, paste from clipboard, or leave blank for a typographic card</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={mediaBusy}
                  className="shrink-0 inline-flex items-center gap-1.5 text-foreground/80 hover:text-foreground px-2.5 py-1.5 rounded border border-[var(--ara-hairline)]"
                >
                  <Upload size={12} aria-hidden />
                  <span>{mediaBusy ? "Reading…" : "Choose"}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate text-foreground">{media.name}</span>
                <button
                  type="button"
                  onClick={() => setMedia({ kind: "typographic" })}
                  aria-label="Remove media"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
            )}
            {mediaError && <p className="mt-2 text-xs text-destructive">{mediaError}</p>}
          </div>

          {/* Single-canvas title & thought */}
          <div className="space-y-4 flex-1">
            <input
              ref={titleInputRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="w-full bg-transparent text-2xl font-medium tracking-[-0.03em] text-foreground placeholder:text-muted-foreground/50 focus:outline-none"
            />

            <textarea
              rows={5}
              value={thought}
              onChange={(e) => handleThoughtChange(e.target.value)}
              placeholder="Write the thought behind this piece, or paste a link…"
              className="w-full bg-transparent resize-none text-sm md:text-base leading-relaxed text-foreground/90 placeholder:text-muted-foreground/50 focus:outline-none"
            />

            {extractedUrl && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground py-1 border-b border-[var(--ara-hairline)]">
                <span className="truncate font-mono-meta">{extractedUrl}</span>
                <button
                  type="button"
                  onClick={() => setExtractedUrl(null)}
                  className="hover:text-foreground"
                  aria-label="Clear link"
                >
                  <X size={12} aria-hidden />
                </button>
              </div>
            )}

            {tagOpen && (
              <input
                type="text"
                value={emotionTag}
                onChange={(e) => setEmotionTag(e.target.value)}
                placeholder="Feeling or tag (e.g. Wired, Calm)"
                className="w-full bg-transparent border-b border-[var(--ara-hairline)] py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-foreground/40"
              />
            )}

            {recState === "recording" && (
              <div className="rounded-md bg-card border border-[var(--ara-hairline)] px-3 py-2 flex items-center gap-3">
                <span className="w-2 h-2 rounded-full bg-[#C85A3F] animate-pulse shrink-0" aria-hidden />
                <span className="font-mono-meta text-xs text-foreground shrink-0">
                  {formatDuration(recElapsed)}
                </span>
                <div className="flex-1 min-w-0">
                  <OrganicWaveform mode="live" analyser={analyserNode} height={28} />
                </div>
              </div>
            )}

            {take && recState !== "recording" && (
              <div className="rounded-md bg-card border border-[var(--ara-hairline)] px-3 py-2 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <OrganicWaveform mode="static" seed={take.recordedAt} peaks={take.waveformPeaks} height={24} />
                </div>
                <span className="font-mono-meta text-[11px] text-muted-foreground shrink-0">
                  {formatDuration(take.durationSeconds)}
                </span>
                <button
                  type="button"
                  onClick={() => setTake(null)}
                  aria-label="Remove voice recording"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X size={13} aria-hidden />
                </button>
              </div>
            )}

            {recState === "error" && (
              <p className="text-xs text-muted-foreground">Microphone unavailable in this browser.</p>
            )}
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          {/* Inline composer bar */}
          <div className="pt-4 border-t border-[var(--ara-hairline)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleVoice}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs border transition-colors duration-150",
                  recState === "recording"
                    ? "border-[#C85A3F] text-[#C85A3F] bg-[#C85A3F]/10"
                    : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground",
                )}
              >
                {recState === "recording" ? (
                  <>
                    <Square size={11} fill="currentColor" aria-hidden />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Mic size={12} aria-hidden />
                    <span>Voice</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setTagOpen((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs border transition-colors duration-150",
                  tagOpen || emotionTag
                    ? "border-foreground/30 text-foreground"
                    : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground",
                )}
              >
                <Hash size={12} aria-hidden />
                <span>{emotionTag.trim() || "Tag"}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 rounded-md bg-foreground text-background px-4 py-2 text-xs font-medium hover:bg-foreground/90 disabled:opacity-35 transition-colors duration-150"
            >
              <span>{saving ? "Saving…" : "Save"}</span>
              <span className="font-mono-meta text-[10px] opacity-70">⌘↵</span>
            </button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
