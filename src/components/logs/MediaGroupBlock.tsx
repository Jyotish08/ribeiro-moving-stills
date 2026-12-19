import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ImageMediaItem, MediaGroupBlock as MediaGroupBlockType, MediaItem } from "@/data/logs";
import { InteractDragPill, type CardPointerMode } from "./InteractDragPill";
import { InteractiveSiteEmbed } from "./InteractiveSiteEmbed";
import { InteractiveVideo } from "./InteractiveVideo";

interface MediaGroupBlockProps {
  block: MediaGroupBlockType;
}

export function MediaGroupBlock({ block }: MediaGroupBlockProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const [cardModes, setCardModes] = useState<Record<string, CardPointerMode>>({});
  const [lightboxImage, setLightboxImage] = useState<ImageMediaItem | null>(null);
  const [isDraggingRail, setIsDraggingRail] = useState(false);

  const dragState = useRef<{
    active: boolean;
    startX: number;
    scrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, scrollLeft: 0, moved: false });

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage]);

  const getMode = (item: MediaItem): CardPointerMode => {
    if (block.layout === "stack") return "interact";
    return cardModes[item.id] ?? "interact";
  };

  const setMode = (id: string, mode: CardPointerMode) => {
    setCardModes((prev) => ({ ...prev, [id]: mode }));
  };

  const handleRailPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (block.layout !== "rail") return;
    if (e.button !== 0) return;
    const rail = railRef.current;
    if (!rail) return;

    dragState.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: rail.scrollLeft,
      moved: false,
    };
    setIsDraggingRail(true);
  };

  const handleRailPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const rail = railRef.current;
    if (!rail) return;
    const dx = e.clientX - dragState.current.startX;
    if (Math.abs(dx) > 4) {
      dragState.current.moved = true;
    }
    rail.scrollLeft = dragState.current.scrollLeft - dx;
  };

  const endRailDrag = () => {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    setIsDraggingRail(false);
    // Reset moved flag after click event has a chance to inspect it
    window.setTimeout(() => {
      dragState.current.moved = false;
    }, 0);
  };

  const renderMediaCard = (item: MediaItem, isRail: boolean) => {
    const mode = getMode(item);
    const interactive = mode === "interact";
    const isInteractiveMedia = item.kind === "site" || item.kind === "video";

    return (
      <figure
        key={item.id}
        className={
          isRail
            ? "shrink-0 w-[min(84vw,700px)] flex flex-col gap-3 select-none"
            : "w-full flex flex-col gap-3"
        }
      >
        <div
          className={`relative w-full ${
            isRail ? "h-[360px] sm:h-[460px] md:h-[520px]" : "h-[380px] sm:h-[520px] md:h-[600px]"
          }`}
        >
          {isRail && isInteractiveMedia && (
            <div className="absolute top-3.5 right-3.5 z-30">
              <InteractDragPill mode={mode} onChange={(next) => setMode(item.id, next)} />
            </div>
          )}

          {item.kind === "image" && (
            <button
              type="button"
              onClick={() => {
                if (!dragState.current.moved) {
                  setLightboxImage(item);
                }
              }}
              className="w-full h-full rounded-[24px] overflow-hidden border border-[#EAEAEA] bg-[#F7F7F7] block text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] cursor-zoom-in"
              aria-label={item.alt || item.caption || "Expand image"}
            >
              <img
                src={item.src}
                alt={item.alt || item.caption || ""}
                draggable={false}
                className={`w-full h-full block transition-transform duration-500 hover:scale-[1.01] ${
                  item.fit === "contain" ? "object-contain p-4" : "object-cover"
                }`}
              />
            </button>
          )}

          {item.kind === "video" && (
            <InteractiveVideo item={item} interactive={interactive} />
          )}

          {item.kind === "site" && (
            <InteractiveSiteEmbed item={item} interactive={interactive} />
          )}
        </div>

        {item.caption && (
          <figcaption className="text-[13px] leading-[1.5] text-[#666666] px-1">
            {item.caption}
          </figcaption>
        )}
      </figure>
    );
  };

  if (block.items.length === 0) {
    return null;
  }

  return (
    <>
      {block.layout === "rail" ? (
        <div className="w-screen relative left-1/2 -translate-x-1/2 my-2">
          <div
            ref={railRef}
            onPointerDown={handleRailPointerDown}
            onPointerMove={handleRailPointerMove}
            onPointerUp={endRailDrag}
            onPointerCancel={endRailDrag}
            onPointerLeave={endRailDrag}
            className={`flex items-start gap-5 sm:gap-7 overflow-x-auto no-scrollbar px-[max(1.5rem,calc((100vw-520px)/2))] py-2 ${
              isDraggingRail ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            {block.items.map((item) => renderMediaCard(item, true))}
          </div>
        </div>
      ) : (
        <div className="max-w-[960px] mx-auto px-6 space-y-12 my-2">
          {block.items.map((item) => renderMediaCard(item, false))}
        </div>
      )}

      {/* Click-to-expand Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.alt || "Expanded image"}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-white/95 backdrop-blur-sm flex flex-col items-center justify-center p-6 sm:p-12 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Close lightbox"
            className="absolute top-6 right-6 rounded-lg border border-[#E5E5E5] bg-white p-2 text-[#111111] hover:border-[#111111] transition-colors cursor-pointer"
          >
            <X size={16} aria-hidden />
          </button>

          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt || ""}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] rounded-[24px] object-contain border border-[#EAEAEA] shadow-sm cursor-default"
          />

          {lightboxImage.caption && (
            <p className="mt-4 text-[13px] text-[#666666] text-center max-w-xl">
              {lightboxImage.caption}
            </p>
          )}
        </div>
      )}
    </>
  );
}
