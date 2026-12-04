import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play, X } from "lucide-react";
import { formatDuration, type VoicePin } from "@/data/artworks";
import { computePinCoords } from "@/data/pins";
import { VoiceRecorder, type RecordedTake } from "./VoiceRecorder";
import { useResolvedMediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";

interface SpatialPinOverlayProps {
  pins: VoicePin[];
  placing?: boolean;
  hidden?: boolean;
  onAddPin?: (pin: Omit<VoicePin, "id">) => Promise<void> | void;
  children: ReactNode;
}

export function SpatialPinOverlay({
  pins,
  placing = false,
  hidden = false,
  onAddPin,
  children,
}: SpatialPinOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<{ xPct: number; yPct: number } | null>(null);
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [activePinId, setActivePinId] = useState<string | null>(null);

  useEffect(() => {
    if (!placing) {
      setPending(null);
      setLabel("");
    }
  }, [placing]);

  useEffect(() => {
    if (hidden) {
      setPending(null);
      setActivePinId(null);
    }
  }, [hidden]);

  if (hidden) {
    return <>{children}</>;
  }

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!placing || !onAddPin || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setPending(computePinCoords(e.clientX, e.clientY, rect));
    setActivePinId(null);
  };

  const handleConfirm = async (take: RecordedTake) => {
    if (!pending || !onAddPin || saving) return;
    setSaving(true);
    try {
      await onAddPin({
        xPct: pending.xPct,
        yPct: pending.yPct,
        audioUrl: take.audioUrl,
        durationSec: take.durationSeconds,
        ...(label.trim() ? { label: label.trim() } : {}),
      });
      setPending(null);
      setLabel("");
    } finally {
      setSaving(false);
    }
  };

  const activePin = pins.find((p) => p.id === activePinId) ?? null;

  return (
    <div
      ref={containerRef}
      onClick={handleCanvasClick}
      className={cn("relative", placing && "cursor-crosshair")}
    >
      {children}

      {pins.map((pin, index) => {
        const isActive = pin.id === activePinId;
        return (
          <button
            key={pin.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPending(null);
              setActivePinId(isActive ? null : pin.id);
            }}
            aria-label={pin.label ? `Play pin ${index + 1}: ${pin.label}` : `Play voice pin ${index + 1}`}
            aria-expanded={isActive}
            style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
            className={cn(
              "absolute z-10 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border border-background text-[11px] font-medium tabular-nums flex items-center justify-center shadow-sm transition-transform duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isActive
                ? "bg-foreground text-background scale-110"
                : "bg-accent text-accent-foreground",
            )}
          >
            {index + 1}
          </button>
        );
      })}

      {activePin && (
        <PinPlaybackPopover
          pin={activePin}
          index={pins.findIndex((p) => p.id === activePin.id) + 1}
          onClose={() => setActivePinId(null)}
        />
      )}

      {pending && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `${Math.min(Math.max(pending.xPct, 20), 80)}%`,
            top: `${Math.min(Math.max(pending.yPct, 20), 75)}%`,
          }}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 w-[min(22rem,calc(100%-2rem))] bg-background border border-separator p-4 shadow-lg space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-label">New voice pin · {pending.xPct}%, {pending.yPct}%</p>
            <button
              type="button"
              onClick={() => setPending(null)}
              aria-label="Close pin recorder"
              className="text-muted-foreground hover:text-foreground"
            >
              <X size={14} />
            </button>
          </div>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (optional)"
            className="w-full bg-transparent border-b border-separator py-1.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent"
          />
          <VoiceRecorder
            maxSeconds={20}
            confirmLabel={saving ? "Saving…" : "Save pin"}
            onConfirm={handleConfirm}
            onCancel={() => setPending(null)}
          />
        </div>
      )}
    </div>
  );
}

function PinPlaybackPopover({
  pin,
  index,
  onClose,
}: {
  pin: VoicePin;
  index: number;
  onClose: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const resolvedPinAudioUrl = useResolvedMediaUrl(pin.audioUrl);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !resolvedPinAudioUrl) return;
    el.currentTime = 0;
    el.play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  }, [pin.id, resolvedPinAudioUrl]);

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      await el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${Math.min(Math.max(pin.xPct, 18), 82)}%`,
        top: `${Math.min(Math.max(pin.yPct + 8, 15), 88)}%`,
      }}
      className="absolute z-20 -translate-x-1/2 w-[min(17rem,calc(100%-2rem))] bg-background border border-separator px-3.5 py-2.5 shadow-lg flex items-center gap-3"
    >
      <audio
        ref={audioRef}
        src={resolvedPinAudioUrl}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause pin note" : "Play pin note"}
        className="shrink-0 w-8 h-8 rounded-full bg-accent text-accent-foreground flex items-center justify-center"
      >
        {playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium truncate">
          Pin {index}{pin.label ? ` · ${pin.label}` : ""}
        </p>
        <p className="text-[11px] text-muted-foreground tabular-nums">
          {formatDuration(pin.durationSec)}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close pin player"
        className="text-muted-foreground hover:text-foreground shrink-0"
      >
        <X size={14} />
      </button>
    </div>
  );
}
