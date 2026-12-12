import { InlineAudioPlayer } from "./InlineAudioPlayer";

interface ArchivalAudioPlayerProps {
  src: string;
  variant: "original" | "revisit";
  durationSeconds?: number;
  peaks?: number[];
  className?: string;
}

export function ArchivalAudioPlayer({
  src,
  variant,
  durationSeconds = 0,
  peaks,
  className,
}: ArchivalAudioPlayerProps) {
  return (
    <InlineAudioPlayer
      seed={src}
      audioUrl={src}
      audioMeta={{ durationSeconds, recordedAt: "" }}
      peaks={peaks}
      variant={variant}
      compact={variant === "revisit"}
      className={className}
    />
  );
}
