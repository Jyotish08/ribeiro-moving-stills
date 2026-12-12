import { ArrowUpRight } from "lucide-react";
import type { StoryMediaItem } from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";

interface PortalImageProps {
  item: StoryMediaItem;
  className?: string;
}

function domainFromUrl(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./i, "");
  } catch {
    return raw;
  }
}

export function PortalImage({ item, className }: PortalImageProps) {
  const src = useResolvedMediaUrl(item.src);
  const hasPortal = Boolean(item.portalUrl?.trim());
  const domain = hasPortal && item.portalUrl ? domainFromUrl(item.portalUrl) : "";

  const imageEl = (
    <div
      className={cn(
        "group relative overflow-hidden rounded-md bg-[#131311]",
        hasPortal && "cursor-pointer",
        className,
      )}
    >
      <img
        src={src}
        alt={item.alt || item.caption || ""}
        className={cn(
          "w-full h-auto block object-cover transition-transform duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          hasPortal && "group-hover:scale-[1.015]",
        )}
      />

      {hasPortal && (
        <>
          {/* Quiet hairline frame fades in on hover */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-md border border-[rgba(236,234,228,0.28)] opacity-0 transition-opacity duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100"
          />

          {/* Frosted-glass corner badge */}
          <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-[#0A0A09]/65 backdrop-blur-md border border-[rgba(236,234,228,0.14)] px-2.5 py-1 font-mono-meta text-[11px] text-[#ECEAE4] opacity-55 transition-opacity duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100">
            <ArrowUpRight
              size={11}
              className="transition-transform duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[2px] group-hover:-translate-y-[2px]"
              aria-hidden
            />
            <span>{domain}</span>
          </span>
        </>
      )}
    </div>
  );

  return (
    <figure className="space-y-2">
      {hasPortal && item.portalUrl ? (
        <a
          href={item.portalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block focus-visible:outline-none"
        >
          {imageEl}
        </a>
      ) : (
        imageEl
      )}
      {item.caption && (
        <figcaption className="text-xs text-muted-foreground leading-relaxed">
          {item.caption}
        </figcaption>
      )}
    </figure>
  );
}
