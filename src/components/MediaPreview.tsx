import type { MediaPreview as MediaPreviewData } from "@/data/artworks";
import { MoodboardOSPreview } from "./previews/MoodboardOSPreview";
import { LiveSiteFrame } from "./LiveSiteFrame";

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
}

export function MediaPreview({ preview, mode = "full", liveUrl, title = "" }: MediaPreviewProps) {
  if (mode === "background") {
    const cls = "absolute inset-0 w-full h-full object-cover";
    if (preview.kind === "video") {
      return (
        <video className={cls} src={preview.src} poster={preview.poster} autoPlay muted loop playsInline aria-label={preview.alt} />
      );
    }
    const src = preview.kind === "image" ? preview.src : preview.poster;
    return <img src={src} alt={preview.alt} className={cls} />;
  }

  if (liveUrl) {
    return <LiveSiteFrame url={liveUrl} title={title} fallback={<FullPreview preview={preview} />} />;
  }
  return <FullPreview preview={preview} />;
}

function FullPreview({ preview }: { preview: MediaPreviewData }) {
  switch (preview.kind) {
    case "image":
      return (
        <div className="image-reveal">
          <img src={preview.src} alt={preview.alt} className="w-full" />
        </div>
      );
    case "video":
      return (
        <video
          className="w-full"
          src={preview.src}
          poster={preview.poster}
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
      return <Component />;
    }
  }
}
