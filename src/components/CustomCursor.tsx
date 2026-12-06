import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";

const INTERACTIVE_SELECTOR = 'button, a, [role="button"], input, textarea, select, [data-cursor]';

export function CustomCursor() {
  const { pathname } = useLocation();
  const isLogsRoute = pathname.startsWith("/logs");
  const cursorRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const [isFine, setIsFine] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(pointer: fine)").matches : false,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const finePointer = window.matchMedia("(pointer: fine)");
    setIsFine(finePointer.matches);
    const onChange = (e: MediaQueryListEvent) => setIsFine(e.matches);
    finePointer.addEventListener("change", onChange);
    return () => finePointer.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!isFine || isLogsRoute) return;

    const el = cursorRef.current;
    const dot = dotRef.current;
    if (!el) return;

    let targetX = -100;
    let targetY = -100;
    let currentX = -100;
    let currentY = -100;
    let targetScale = 1;
    let currentScale = 1;
    let isVisible = false;
    let rafId = 0;

    const LERP = 0.18;

    const render = () => {
      currentX += (targetX - currentX) * LERP;
      currentY += (targetY - currentY) * LERP;
      currentScale += (targetScale - currentScale) * LERP;

      el.style.transform = `translate3d(${currentX - 5}px, ${currentY - 5}px, 0) scale(${currentScale})`;
      el.style.opacity = isVisible ? "1" : "0";

      const dx = Math.abs(targetX - currentX);
      const dy = Math.abs(targetY - currentY);
      const ds = Math.abs(targetScale - currentScale);

      if (dx > 0.05 || dy > 0.05 || ds > 0.005) {
        rafId = window.requestAnimationFrame(render);
      } else {
        rafId = 0;
      }
    };

    const schedule = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    const updateMode = (target: HTMLElement | null) => {
      const previewEl = target?.closest('[data-cursor="preview"]');
      const actionEl = target?.closest('[data-cursor="action"], .bg-accent');
      const interactiveEl = target?.closest(INTERACTIVE_SELECTOR);

      if (actionEl) {
        el.style.mixBlendMode = "normal";
        el.style.backgroundColor = "transparent";
        el.style.boxShadow = "inset 0 0 0 1px #EDEEF0";
        if (dot) dot.style.opacity = "0";
        targetScale = 2.2;
      } else if (previewEl) {
        el.style.mixBlendMode = "difference";
        el.style.backgroundColor = "#FFFFFF";
        el.style.boxShadow = "none";
        if (dot) dot.style.opacity = "1";
        targetScale = 5.6;
      } else if (interactiveEl) {
        el.style.mixBlendMode = "difference";
        el.style.backgroundColor = "#FFFFFF";
        el.style.boxShadow = "none";
        if (dot) dot.style.opacity = "0";
        targetScale = 1.8;
      } else {
        el.style.mixBlendMode = "difference";
        el.style.backgroundColor = "#FFFFFF";
        el.style.boxShadow = "none";
        if (dot) dot.style.opacity = "0";
        targetScale = 1;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!isVisible) {
        isVisible = true;
        currentX = targetX;
        currentY = targetY;
      }
      schedule();
    };

    const onMouseOver = (e: MouseEvent) => {
      updateMode(e.target as HTMLElement | null);
      schedule();
    };

    const onMouseOut = (e: MouseEvent) => {
      updateMode(e.relatedTarget as HTMLElement | null);
      schedule();
    };

    const onMouseLeave = () => {
      isVisible = false;
      el.style.opacity = "0";
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseover", onMouseOver, { passive: true });
    document.addEventListener("mouseout", onMouseOut, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseover", onMouseOver);
      document.removeEventListener("mouseout", onMouseOut);
      document.removeEventListener("mouseleave", onMouseLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isFine, isLogsRoute]);

  if (!isFine || isLogsRoute || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-[9999] h-2.5 w-2.5 rounded-full bg-white mix-blend-difference opacity-0 will-change-transform flex items-center justify-center"
    >
      <span
        ref={dotRef}
        className="w-[2px] h-[2px] rounded-full bg-white opacity-0 transition-opacity duration-150"
      />
    </div>,
    document.body,
  );
}
