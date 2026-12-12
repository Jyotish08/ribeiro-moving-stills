import type { MediaPreview } from "@/data/artworks";
import { todayISODate, type NewArtworkInput } from "@/data/artworkStore";
import type { RecordedTake } from "@/components/VoiceRecorder";

export interface SparkCapture {
  title: string;
  drive: string;
  take: (RecordedTake & { waveformPeaks?: number[] }) | null;
  media: MediaPreview | null;
  liveUrl: string | null;
}

/** Adapts quick capture to the existing Spark model, without changing store rules. */
export function buildSparkInput(capture: SparkCapture, now = new Date()): NewArtworkInput {
  const title =
    capture.title.trim() ||
    `Spark — ${now.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  return {
    status: "spark",
    hasVisualCover: Boolean(capture.media),
    title,
    dateCreated: todayISODate(now),
    eraLabel: "",
    emotionTag: "",
    initialDriveNote: capture.drive.trim(),
    medium: capture.liveUrl ? "web-ui" : "traditional-digital",
    mediaPreview: capture.media ?? { kind: "image", src: "/placeholder.svg", alt: "Spark without a rough image" },
    ...(capture.liveUrl ? { liveUrl: capture.liveUrl } : {}),
    audioUrl: capture.take?.audioUrl ?? null,
    ...(capture.take?.waveformPeaks?.length ? { waveformPeaks: capture.take.waveformPeaks } : {}),
    audioMeta: capture.take
      ? { durationSeconds: capture.take.durationSeconds, recordedAt: capture.take.recordedAt, recordedOn: "Quick Spark recording" }
      : { durationSeconds: 0, recordedAt: now.toISOString(), missingReason: "No memo was recorded when this Spark was captured." },
  };
}
