import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatArtworkDate, getCoverImage, type Artwork } from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";

interface AwaitingReflectionIndexProps {
  items: Artwork[];
}

export function AwaitingReflectionIndex({ items }: AwaitingReflectionIndexProps) {
  const navigate = useNavigate();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isFinePointer, setIsFinePointer] = useState(false);

  const previewRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);
  const targetPos = useRef({ x: -500, y: -500 });
  const currentPos = useRef({ x: -500, y: -500 });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(pointer: fine)");
    const update = () => setIsFinePointer(mq.matches && window.innerWidth >= 768);
    update();
    mq.addEventListener("change", update);
    window.addEventListener("resize", update, { passive: true });
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    if (!isFinePointer) return;

    const LERP = 0.14;

    const render = () => {
      const el = previewRef.current;
      if (!el) return;

      currentPos.current.x += (targetPos.current.x - currentPos.current.x) * LERP;
      currentPos.current.y += (targetPos.current.y - currentPos.current.y) * LERP;

      // Offset slightly so the preview sits cleanly beside the cursor
      const offsetX = 24;
      const offsetY = -140;
      const x = Math.min(window.innerWidth - 360, Math.max(16, currentPos.current.x + offsetX));
      const y = Math.min(window.innerHeight - 340, Math.max(16, currentPos.current.y + offsetY));

      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;

      const dx = Math.abs(targetPos.current.x - currentPos.current.x);
      const dy = Math.abs(targetPos.current.y - currentPos.current.y);
      if (dx > 0.1 || dy > 0.1) {
        rafRef.current = window.requestAnimationFrame(render);
      } else {
        rafRef.current = 0;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      targetPos.current.x = e.clientX;
      targetPos.current.y = e.clientY;
      if (!rafRef.current) {
        rafRef.current = window.requestAnimationFrame(render);
      }
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, [isFinePointer]);

  const handleRowEnter = (id: string) => {
    if (!isFinePointer) return;
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredId(id);
    }, 80);
  };

  const handleListLeave = () => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    setHoveredId(null);
  };

  const handleRowClick = (item: Artwork) => {
    if (isFinePointer) {
      navigate(`/work/${item.id}`);
    } else {
      setExpandedId((prev) => (prev === item.id ? null : item.id));
    }
  };

  const activeItem = items.find((item) => item.id === hoveredId) ?? null;
  const activeCoverUrl = useResolvedMediaUrl(activeItem ? getCoverImage(activeItem) : null);

  return (
    <section
      className="container-wide py-12 border-b border-neutral-200 dark:border-neutral-800"
      aria-label="Unvisited Moments Queue"
    >
      <div className="mb-8">
        <p className="font-mono text-[10px] uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
          Zone B · Unvisited Moments Queue
        </p>
        <h2 className="font-display text-xl md:text-2xl font-bold tracking-tight mt-1 text-black dark:text-white">
          Artifacts Awaiting Reflection
        </h2>
      </div>

      {/* Full-Width Editorial Index List */}
      <div
        onMouseLeave={handleListLeave}
        className="w-full border-t border-neutral-200 dark:border-neutral-800"
      >
        {items.map((item, idx) => {
          const indexStr = String(idx + 1).padStart(2, "0");
          const isHovered = hoveredId === item.id;
          const isDimmed = hoveredId !== null && !isHovered;
          const isExpanded = expandedId === item.id;

          return (
            <div
              key={item.id}
              onMouseEnter={() => handleRowEnter(item.id)}
              className={`border-b transition-opacity duration-300 ${
                isHovered
                  ? "border-black dark:border-white opacity-100"
                  : isDimmed
                    ? "border-neutral-200 dark:border-neutral-800 opacity-45"
                    : "border-neutral-200 dark:border-neutral-800 opacity-100"
              }`}
            >
              <button
                type="button"
                onClick={() => handleRowClick(item)}
                aria-expanded={!isFinePointer ? isExpanded : undefined}
                className="w-full py-5 md:py-6 flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-6 text-left focus:outline-none"
              >
                {/* Left: Monospace index + Large Neo-Grotesque uppercase title */}
                <div className="flex items-baseline gap-4 md:gap-8 min-w-0">
                  <span className="font-mono text-xs tracking-widest text-neutral-500 dark:text-neutral-400 shrink-0">
                    {indexStr}
                  </span>
                  <h3
                    className={`font-display text-2xl sm:text-4xl md:text-5xl font-bold uppercase tracking-tight text-black dark:text-white truncate transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isHovered ? "translate-x-2" : "translate-x-0"
                    }`}
                  >
                    {item.title}
                  </h3>
                </div>

                {/* Right: Monospace era & date + subtle arrow */}
                <div className="flex items-center justify-between md:justify-end gap-4 pl-8 md:pl-0 shrink-0">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                    {item.eraLabel} · {formatArtworkDate(item.dateCreated)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`font-mono text-sm text-black dark:text-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isHovered ? "translate-x-1" : "translate-x-0"
                    }`}
                  >
                    →
                  </span>
                </div>
              </button>

              {/* Mobile / Touch Inline Accordion Fallback */}
              <div
                className="md:hidden grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ gridTemplateRows: isExpanded ? "1fr" : "0fr" }}
              >
                <div className="overflow-hidden">
                  <div className="pb-6 pl-8 pr-2 space-y-4">
                    {item.initialDriveNote && (
                      <p className="font-serif italic text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                        “{item.initialDriveNote}”
                      </p>
                    )}
                    <Link
                      to={`/work/${item.id}`}
                      className="group relative overflow-hidden inline-flex items-center gap-2 rounded-none border border-black dark:border-white px-4 py-2.5 font-sans text-xs font-medium uppercase tracking-widest text-black dark:text-white transition-colors duration-300 hover:text-white dark:hover:text-black focus-visible:text-white dark:focus-visible:text-black"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-0 origin-left scale-x-0 bg-black dark:bg-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-focus-visible:scale-x-100"
                      />
                      <span className="relative z-10">OPEN &amp; RECORD REFLECTION →</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Hover-Driven Floating Live Preview */}
      {isFinePointer && (
        <div
          ref={previewRef}
          aria-hidden="true"
          className={`pointer-events-none fixed top-0 left-0 z-40 w-[330px] rounded-none border border-black dark:border-white bg-white text-black dark:bg-black dark:text-white p-4 will-change-transform transition-opacity duration-200 ${
            activeItem ? "opacity-100" : "opacity-0"
          }`}
        >
          {activeItem && (
            <div key={activeItem.id} className="space-y-3 animate-fade-in">
              <div className="w-full aspect-[16/10] overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900">
                {activeCoverUrl ? (
                  <img
                    src={activeCoverUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-mono text-[10px] uppercase tracking-widest text-neutral-400">
                    {activeItem.eraLabel}
                  </div>
                )}
              </div>

              {activeItem.initialDriveNote && (
                <p className="font-serif italic text-sm leading-relaxed text-neutral-800 dark:text-neutral-200 line-clamp-3">
                  “{activeItem.initialDriveNote}”
                </p>
              )}

              <p className="font-mono text-[10px] uppercase tracking-widest text-neutral-500 dark:text-neutral-400 pt-1 border-t border-neutral-200 dark:border-neutral-800">
                CLICK TO OPEN &amp; RECORD REFLECTION →
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
