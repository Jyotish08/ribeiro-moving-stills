/** Clamp a percentage coordinate to stay cleanly inside the media frame. */
export function clampPinPct(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.round(Math.min(98, Math.max(2, value)) * 10) / 10;
}

/** Convert a pointer click on an element rect into clamped (xPct, yPct) coordinates. */
export function computePinCoords(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { xPct: number; yPct: number } {
  if (rect.width <= 0 || rect.height <= 0) {
    return { xPct: 50, yPct: 50 };
  }
  const rawX = ((clientX - rect.left) / rect.width) * 100;
  const rawY = ((clientY - rect.top) / rect.height) * 100;
  return {
    xPct: clampPinPct(rawX),
    yPct: clampPinPct(rawY),
  };
}
