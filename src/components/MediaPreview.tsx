import type { MediaPreview as MediaPreviewData, VoicePin } from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";
import { MoodboardOSPreview } from "./previews/MoodboardOSPreview";
import { LiveSiteFrame } from "./LiveSiteFrame";
import { SpatialPinOverlay } from "./SpatialPinOverlay";

const INTERACTIVE_PREVIEWS = {
  "moodboard-os": MoodboardOSPreview,
} as const;

interface MediaPreviewProps {
  preview: MediaPreviewData;
  /** "background" fills its parent (hero); "full" shows the work itself. */
  mode?: "background" | "full";
  /** Live website for Web/UI pieces; shown in a browser frame with the preview as fallback. */
  liveUrl?: string;
  title?: string;
  /** Spatial voice pins overlaid on images and web-UI screenshots. */
  pins?: VoicePin[];
  placingPin?: boolean;
  hidePins?: boolean;
  onAddPin?: (pin: Omit<VoicePin, "id">) => Promise<void> | void;
}

export function MediaPreview({
  preview,
  mode = "full",
  liveUrl,
  title = "",
  pins = [],
  placingPin = false,
  hidePins = false,
  onAddPin,
}: MediaPreviewProps) {
  const bgImageSrc = useResolvedMediaUrl(
    mode === "background" ? (preview.kind === "image" ? preview.src : preview.poster) : null,
  );
  const bgVideoSrc = useResolvedMediaUrl(mode === "background" && preview.kind === "video" ? preview.src : null);

  if (mode === "background") {
    const cls = "absolute inset-0 w-full h-full object-cover";
    if (preview.kind === "video") {
      return (
        <video className={cls} src={bgVideoSrc} poster={bgImageSrc} autoPlay muted loop playsInline aria-label={preview.alt} />
      );
    }
    return <img src={bgImageSrc} alt={preview.alt} className={cls} />;
  }

  const full = <FullPreview preview={preview} pins={pins} placingPin={placingPin} hidePins={hidePins} onAddPin={onAddPin} />;
  if (liveUrl) {
    return <LiveSiteFrame url={liveUrl} title={title} fallback={full} />;
  }
  return full;
}

function FullPreview({
  preview,
  pins,
  placingPin,
  hidePins,
  onAddPin,
}: {
  preview: MediaPreviewData;
  pins: VoicePin[];
  placingPin: boolean;
  hidePins: boolean;
  onAddPin?: (pin: Omit<VoicePin, "id">) => Promise<void> | void;
}) {
  const resolvedSrc = useResolvedMediaUrl(preview.kind === "image" || preview.kind === "video" ? preview.src : null);
  const resolvedPoster = useResolvedMediaUrl(preview.kind === "video" ? preview.poster : null);

  switch (preview.kind) {
    case "image":
      return (
        <SpatialPinOverlay pins={pins} placing={placingPin} hidden={hidePins} onAddPin={onAddPin}>
          <div className="ara-media-frame image-reveal" data-cursor="preview">
            <img src={resolvedSrc} alt={preview.alt} className="w-full" />
          </div>
        </SpatialPinOverlay>
      );
    case "video":
      return (
        <video
          className="w-full"
          src={resolvedSrc}
          poster={resolvedPoster}
          autoPlay
          muted
          loop
          playsInline
          controls
          aria-label={preview.alt}
        />
      );
    case "interactive-ui": {
      const Component = INTERACTIVE_PREVIEWS[preview.component];
      return (
        <SpatialPinOverlay pins={pins} placing={placingPin} hidden={hidePins} onAddPin={onAddPin}>
          <Component />
        </SpatialPinOverlay>
      );
    }
  }
}
