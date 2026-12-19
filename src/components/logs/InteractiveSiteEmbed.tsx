import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Globe, AlertCircle } from "lucide-react";
import { resolveViewportDimensions, type SiteMediaItem } from "@/data/logs";

interface InteractiveSiteEmbedProps {
  item: SiteMediaItem;
  interactive: boolean;
  className?: string;
}

export function InteractiveSiteEmbed({
  item,
  interactive,
  className = "",
}: InteractiveSiteEmbedProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [slow, setSlow] = useState(false);

  const { width: targetW, height: targetH } = resolveViewportDimensions(item);

  useEffect(() => {
    setLoaded(false);
    setBlocked(false);
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), 6000);
    return () => window.clearTimeout(timer);
  }, [item.url]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({ width: rect.width, height: rect.height });
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let host = item.url;
  try {
    host = new URL(item.url).host;
  } catch {
    // keep raw url
  }

  const showFrame = item.showFrame !== false;

  // Compute uniform scale so the exact targetW x targetH viewport fits cleanly inside the stage
  const scale =
    stageSize.width > 0 && stageSize.height > 0
      ? Math.min(stageSize.width / targetW, stageSize.height / targetH)
      : 0.5;

  const scaledW = Math.round(targetW * scale);
  const scaledH = Math.round(targetH * scale);

  return (
    <div
      className={`relative w-full h-full flex flex-col bg-[#F7F7F7] rounded-[24px] overflow-hidden border border-[#EAEAEA] ${className}`}
    >
      {/* Optional minimal device/window frame */}
      {showFrame && (
        <div
          className="relative z-10 flex items-center justify-between gap-3 px-4 py-2.5 bg-white border-b border-[#EAEAEA] text-[12px] text-[#666666] shrink-0"
          onPointerDown={(e) => {
            if (interactive) e.stopPropagation();
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Globe size={13} className="text-[#999999] shrink-0" aria-hidden />
            <span className="truncate text-[#111111] font-medium">{host}</span>
            <span className="text-[#999999] tabular-nums shrink-0">
              {targetW}×{targetH}
            </span>
          </div>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-[#666666] hover:text-[#111111] transition-colors shrink-0"
          >
            <span>Open</span>
            <ArrowUpRight size={13} aria-hidden />
          </a>
        </div>
      )}

      {/* Scaled interactive viewport stage */}
      <div
        ref={stageRef}
        className="relative flex-1 w-full min-h-0 flex items-center justify-center overflow-hidden bg-[#F4F4F5]"
      >
        {blocked ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-8 max-w-sm">
            <AlertCircle size={20} className="text-[#666666] mb-3" aria-hidden />
            <p className="text-sm font-medium text-[#111111] mb-1">
              Site blocks embedding
            </p>
            <p className="text-xs text-[#666666] mb-4 leading-relaxed">
              {host} refuses framing via X-Frame-Options or Content-Security-Policy.
            </p>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors"
            >
              <span>Open in new tab</span>
              <ArrowUpRight size={13} aria-hidden />
            </a>
          </div>
        ) : (
          <div
            className="relative bg-white shadow-sm overflow-hidden"
            style={{
              width: `${scaledW}px`,
              height: `${scaledH}px`,
            }}
          >
            {!loaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FAFAFA] text-[#666666] text-xs gap-2 z-10 px-4 text-center">
                <span>Loading {host}…</span>
                {slow && (
                  <div className="flex flex-col items-center gap-2 mt-1">
                    <span className="text-[11px] text-[#888888]">
                      Taking a while? The site may block embedding.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBlocked(true)}
                        className="rounded-md border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] text-[#111111] hover:border-[#111111]"
                      >
                        Show fallback
                      </button>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] text-[#111111] hover:border-[#111111]"
                      >
                        Open in new tab <ArrowUpRight size={11} aria-hidden />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            <iframe
              src={item.url}
              title={item.title || `Embedded site: ${host}`}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
              loading="lazy"
              onLoad={() => setLoaded(true)}
              onError={() => setBlocked(true)}
              style={{
                width: `${targetW}px`,
                height: `${targetH}px`,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
                pointerEvents: interactive ? "auto" : "none",
              }}
              className="border-0 bg-white block"
            />
          </div>
        )}

        {/* Transparent drag-capture layer in Hand / Drag mode */}
        {!interactive && (
          <div
            className="absolute inset-0 z-20 cursor-grab active:cursor-grabbing bg-transparent"
            aria-label="Drag to slide horizontal row"
          />
        )}
      </div>
    </div>
  );
}
