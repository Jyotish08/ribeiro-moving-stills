import type { AudioMeta } from "@/data/artworks";
import { InlineAudioPlayer } from "./InlineAudioPlayer";

interface VoiceMemoPlayerProps {
  seed: string;
  audioUrl: string | null;
  audioMeta: AudioMeta;
  peaks?: number[];
  sealedUntil?: string;
  size?: "default" | "compact";
  label?: string;
}

export function VoiceMemoPlayer({
  seed,
  audioUrl,
  audioMeta,
  peaks,
  sealedUntil,
  size = "default",
  label = "Voice memo",
}: VoiceMemoPlayerProps) {
  return (
    <InlineAudioPlayer
      seed={seed}
      audioUrl={audioUrl}
      audioMeta={audioMeta}
      peaks={peaks}
      sealedUntil={sealedUntil}
      compact={size === "compact"}
      variant={size === "compact" ? "revisit" : "original"}
      label={label}
    />
  );
}
