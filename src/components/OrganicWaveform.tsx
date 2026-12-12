import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const SAMPLE_POINTS = 60;

/** Generate a smooth deterministic 60-point wave for seed pieces lacking saved peaks. */
export function deterministicWavePeaks(seed: string, count = SAMPLE_POINTS): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const n = ((h >>> 0) % 1000) / 1000;
    const hanning = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, count - 1)));
    const prev = out[i - 1] ?? 0.25;
    const raw = (0.2 + n * 0.75) * (0.25 + 0.75 * hanning);
    out.push(Number((prev * 0.45 + raw * 0.55).toFixed(3)));
  }
  return out;
}

/** Downsample a history of captured frame amplitudes into 60 normalized peaks [0.05..1]. */
export function downsampleWaveformPeaks(rawSamples: number[], targetCount = SAMPLE_POINTS): number[] {
  if (rawSamples.length === 0) {
    return Array.from({ length: targetCount }, (_, i) => {
      const hanning = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, targetCount - 1)));
      return Number((0.12 + 0.35 * hanning).toFixed(3));
    });
  }
  const out: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor((i * rawSamples.length) / targetCount);
    const end = Math.max(start + 1, Math.floor(((i + 1) * rawSamples.length) / targetCount));
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += rawSamples[j] ?? 0;
    }
    const avg = sum / (end - start);
    const hanning = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, targetCount - 1)));
    const val = Math.min(1, Math.max(0.06, avg * (0.3 + 0.7 * hanning)));
    out.push(Number(val.toFixed(3)));
  }
  return out;
}

interface OrganicWaveformProps {
  mode: "live" | "static" | "scrubbable";
  /** Live Web Audio analyser node when mode === "live". */
  analyser?: AnalyserNode | null;
  /** Optional ref to push live RMS levels for downsampling on stop. */
  onLiveSample?: (level: number) => void;
  /** Saved 60-point normalized peaks for static/scrubbable rendering. */
  peaks?: number[];
  /** Seed used when peaks are unavailable. */
  seed?: string;
  /** Playback progress [0..1] for scrubbable/static playback highlight. */
  progress?: number;
  /** Called when user clicks or drags across the waveform in scrubbable mode. */
  onSeek?: (ratio: number) => void;
  /** Optional keyboard seek step callback. */
  onStepSeek?: (deltaSeconds: number) => void;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

function drawSmoothCurve(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  strokeStyle: string,
  lineWidth: number,
) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const xc = (points[i].x + points[i + 1].x) / 2;
    const yc = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

export function OrganicWaveform({
  mode,
  analyser = null,
  onLiveSample,
  peaks,
  seed = "ara-wave",
  progress = 0,
  onSeek,
  onStepSeek,
  height = 44,
  className,
  ariaLabel = "Audio waveform",
}: OrganicWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const sampleCbRef = useRef(onLiveSample);
  sampleCbRef.current = onLiveSample;

  const resolvedPeaks = peaks && peaks.length > 4 ? peaks : deterministicWavePeaks(seed, SAMPLE_POINTS);

  // Live Web Audio AnalyserNode rendering
  useEffect(() => {
    if (mode !== "live") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pointCount = 56;
    const bufferLen = analyser ? analyser.fftSize : 128;
    const timeData = new Uint8Array(bufferLen);
    let rafId = 0;

    const renderFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== h * dpr) {
        canvas.width = width * dpr;
        canvas.height = h * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, h);

      let rms = 0;
      if (analyser) {
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const centered = (timeData[i] - 128) / 128;
          sumSq += centered * centered;
        }
        rms = Math.sqrt(sumSq / timeData.length);
        sampleCbRef.current?.(Math.min(1, rms * 2.8));
      }

      const midY = h / 2;
      const maxAmp = h * 0.42;
      const points: Array<{ x: number; y: number }> = [];

      for (let i = 0; i < pointCount; i++) {
        const t = i / (pointCount - 1);
        const hanning = 0.5 * (1 - Math.cos(2 * Math.PI * t));
        let sample = 0;
        if (analyser) {
          const idx = Math.min(timeData.length - 1, Math.floor(t * (timeData.length - 1)));
          sample = ((timeData[idx] - 128) / 128) * 2.4;
        }
        const amp = Math.max(-1, Math.min(1, sample)) * hanning * maxAmp;
        points.push({
          x: t * width,
          y: midY + amp,
        });
      }

      drawSmoothCurve(ctx, points, "#C85A3F", 1.5);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mode, analyser]);

  // Static & Scrubbable rendering
  useEffect(() => {
    if (mode === "live") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== h * dpr) {
        canvas.width = width * dpr;
        canvas.height = h * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, h);

      const midY = h / 2;
      const maxAmp = h * 0.4;
      const count = resolvedPeaks.length;
      const upperPoints: Array<{ x: number; y: number }> = [];
      const lowerPoints: Array<{ x: number; y: number }> = [];

      for (let i = 0; i < count; i++) {
        const t = i / Math.max(1, count - 1);
        const hanning = 0.5 * (1 - Math.cos(2 * Math.PI * t));
        const polarity = i % 2 === 0 ? 1 : -1;
        const amp = resolvedPeaks[i] * maxAmp * (0.2 + 0.8 * hanning);
        upperPoints.push({ x: t * width, y: midY - amp * (polarity > 0 ? 1 : 0.72) });
        lowerPoints.push({ x: t * width, y: midY + amp * (polarity > 0 ? 0.72 : 1) });
      }

      const clampedProgress = Math.max(0, Math.min(1, progress));
      const splitX = clampedProgress * width;

      const styles = getComputedStyle(document.documentElement);
      const playedColor = styles.getPropertyValue("--ara-ink").trim() || "#ECEAE4";
      const unplayedColor = styles.getPropertyValue("--ara-ink-muted").trim() || "#6E6B64";

      // Unplayed base wave
      ctx.save();
      drawSmoothCurve(ctx, upperPoints, unplayedColor, 1.5);
      ctx.globalAlpha = 0.45;
      drawSmoothCurve(ctx, lowerPoints, unplayedColor, 1.25);
      ctx.restore();

      // Played clipped wave
      if (clampedProgress > 0.001) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, h);
        ctx.clip();
        drawSmoothCurve(ctx, upperPoints, playedColor, 1.5);
        ctx.globalAlpha = 0.65;
        drawSmoothCurve(ctx, lowerPoints, playedColor, 1.25);
        ctx.restore();
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [mode, resolvedPeaks, progress]);

  const ratioFromClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  if (mode === "scrubbable") {
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onSeek?.(ratioFromClientX(e.clientX));
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          onSeek?.(ratioFromClientX(e.clientX));
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            onStepSeek?.(5);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            onStepSeek?.(-5);
          }
        }}
        className={cn("relative w-full cursor-pointer select-none touch-none focus-visible:outline-none", className)}
        style={{ height }}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>
    );
  }

  return (
    <div className={cn("relative w-full select-none", className)} style={{ height }}>
      <canvas ref={canvasRef} aria-label={ariaLabel} className="block w-full h-full" />
    </div>
  );
}
