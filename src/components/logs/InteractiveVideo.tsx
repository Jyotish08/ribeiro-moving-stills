import { useEffect, useRef, useState } from "react";
import { Pause, Play, Repeat, Volume2, VolumeX } from "lucide-react";
import type { VideoMediaItem } from "@/data/logs";

interface InteractiveVideoProps {
  item: VideoMediaItem;
  interactive: boolean;
  className?: string;
}

export function InteractiveVideo({
  item,
  interactive,
  className = "",
}: InteractiveVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(Boolean(item.autoplayLoop));
  const [isMuted, setIsMuted] = useState(true);
  const [isLoop, setIsLoop] = useState(item.autoplayLoop ?? true);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.loop = isLoop;
  }, [isLoop]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (item.autoplayLoop) {
      vid.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, [item.autoplayLoop]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    setIsMuted(vid.muted);
  };

  const handleScrub = (value: number) => {
    const vid = videoRef.current;
    if (!vid || !duration) return;
    const nextTime = (value / 100) * duration;
    vid.currentTime = nextTime;
    setProgress(value);
  };

  return (
    <div
      className={`relative w-full h-full rounded-[24px] overflow-hidden bg-[#111111] border border-[#EAEAEA] group ${className}`}
    >
      <video
        ref={videoRef}
        src={item.src}
        poster={item.poster}
        muted={isMuted}
        loop={isLoop}
        playsInline
        preload="metadata"
        onClick={() => {
          if (interactive) togglePlay();
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
        }}
        onTimeUpdate={(e) => {
          const vid = e.currentTarget;
          if (vid.duration > 0) {
            setProgress((vid.currentTime / vid.duration) * 100);
          }
        }}
        className="w-full h-full object-cover block"
      />

      {/* Minimal interactive control bar */}
      {interactive && (
        <div
          className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-2.5 rounded-full backdrop-blur-md bg-black/55 text-white px-3 py-1.5 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause video" : "Play video"}
            className="p-1 rounded-full hover:bg-white/15 transition-colors"
          >
            {isPlaying ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
          </button>

          <input
            type="range"
            min={0}
            max={100}
            step={0.1}
            value={progress}
            onChange={(e) => handleScrub(Number(e.target.value))}
            aria-label="Seek video timeline"
            className="flex-1 h-1 accent-white cursor-pointer bg-white/30 rounded-full"
          />

          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? "Unmute video" : "Mute video"}
            className="p-1 rounded-full hover:bg-white/15 transition-colors"
          >
            {isMuted ? <VolumeX size={13} aria-hidden /> : <Volume2 size={13} aria-hidden />}
          </button>

          <button
            type="button"
            onClick={() => setIsLoop((prev) => !prev)}
            aria-pressed={isLoop}
            title={isLoop ? "Autoplay loop on" : "Loop off"}
            aria-label="Toggle loop"
            className={`p-1 rounded-full transition-colors ${
              isLoop ? "bg-white text-[#111111]" : "text-white/75 hover:bg-white/15"
            }`}
          >
            <Repeat size={12} aria-hidden />
          </button>
        </div>
      )}

      {/* Drag capture layer in Hand mode */}
      {!interactive && (
        <div
          className="absolute inset-0 z-20 cursor-grab active:cursor-grabbing bg-transparent"
          aria-label="Drag to slide horizontal row"
        />
      )}
    </div>
  );
}
