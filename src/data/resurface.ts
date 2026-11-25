import type { Artwork } from "./artworks";

/** Spaced-repetition intervals in days: 7d → 30d → 90d → 1y. */
export const RESURFACE_INTERVALS_DAYS = [7, 30, 90, 365] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseIsoDate(iso: string): Date {
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
}

/** Whether an artwork's original voice memo is currently time-locked. */
export function isMemoSealed(
  artwork: Pick<Artwork, "sealedUntil">,
  now: Date = new Date(),
): { sealed: boolean; daysRemaining: number } {
  if (!artwork.sealedUntil) return { sealed: false, daysRemaining: 0 };
  const unlock = parseIsoDate(artwork.sealedUntil);
  if (Number.isNaN(unlock.getTime())) return { sealed: false, daysRemaining: 0 };
  const diffMs = unlock.getTime() - now.getTime();
  if (diffMs <= 0) return { sealed: false, daysRemaining: 0 };
  return {
    sealed: true,
    daysRemaining: Math.max(1, Math.ceil(diffMs / MS_PER_DAY)),
  };
}

/** Format a seal unlock date for editorial display (e.g. "May 25, 2027"). */
export function formatSealDate(iso: string): string {
  const d = parseIsoDate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** Latest of `dateCreated` and the most recent revisit memo's `recordedAt`. */
export function getResurfaceAnchorDate(artwork: Pick<Artwork, "dateCreated" | "revisitMemos">): Date {
  let latest = parseIsoDate(artwork.dateCreated);
  if (artwork.revisitMemos && artwork.revisitMemos.length > 0) {
    for (const revisit of artwork.revisitMemos) {
      const d = parseIsoDate(revisit.recordedAt);
      if (!Number.isNaN(d.getTime()) && (Number.isNaN(latest.getTime()) || d.getTime() > latest.getTime())) {
        latest = d;
      }
    }
  }
  return latest;
}

/** Advance to the next spaced-repetition interval step (capped at 365d). */
export function nextResurfaceStep(currentStep?: number): number {
  const step = Math.max(0, currentStep ?? 0);
  return Math.min(step + 1, RESURFACE_INTERVALS_DAYS.length - 1);
}

/**
 * Picks the most overdue piece whose interval (7d → 30d → 90d → 1y from
 * `dateCreated` or last revisit) has passed and hasn't been dismissed recently.
 */
export function getDueResurfacePiece(artworks: Artwork[], now: Date = new Date()): Artwork | null {
  const nowMs = now.getTime();
  let bestPiece: Artwork | null = null;
  let bestOverdueMs = -Infinity;

  for (const artwork of artworks) {
    if (!artwork.audioUrl) continue;
    if (isMemoSealed(artwork, now).sealed) continue;

    const step = Math.min(Math.max(0, artwork.resurfaceStep ?? 0), RESURFACE_INTERVALS_DAYS.length - 1);
    const intervalMs = RESURFACE_INTERVALS_DAYS[step] * MS_PER_DAY;

    const anchorMs = getResurfaceAnchorDate(artwork).getTime();
    if (Number.isNaN(anchorMs)) continue;
    if (nowMs - anchorMs < intervalMs) continue;

    let effectiveAnchorMs = anchorMs;
    if (artwork.lastResurfacedAt) {
      const dismissedMs = parseIsoDate(artwork.lastResurfacedAt).getTime();
      if (!Number.isNaN(dismissedMs)) {
        if (nowMs - dismissedMs < intervalMs) continue;
        effectiveAnchorMs = Math.max(anchorMs, dismissedMs);
      }
    }

    const overdueMs = nowMs - effectiveAnchorMs - intervalMs;
    if (overdueMs > bestOverdueMs) {
      bestOverdueMs = overdueMs;
      bestPiece = artwork;
    }
  }

  return bestPiece;
}

/** Whole days elapsed since the piece was created. */
export function getDaysSinceCreated(artwork: Pick<Artwork, "dateCreated">, now: Date = new Date()): number {
  const created = parseIsoDate(artwork.dateCreated);
  if (Number.isNaN(created.getTime())) return 0;
  return Math.max(1, Math.floor((now.getTime() - created.getTime()) / MS_PER_DAY));
}

/** Editorial prompt for the resurfacing banner. */
export function formatResurfaceBannerText(artwork: Artwork, now: Date = new Date()): string {
  const days = getDaysSinceCreated(artwork, now);
  const dayLabel = days === 1 ? "1 day" : `${days} days`;
  let timeSuffix = "";
  if (artwork.audioMeta?.recordedAt) {
    const recorded = parseIsoDate(artwork.audioMeta.recordedAt);
    if (!Number.isNaN(recorded.getTime())) {
      timeSuffix = ` at ${recorded.toLocaleTimeString("en-US", { hour: "numeric" })}`;
    }
  }
  return `${dayLabel} since you made ${artwork.title}${timeSuffix} — listen back?`;
}
