/** Real relative elapsed time from an ISO date or timestamp. Never hardcoded. */
export function formatRelativeElapsed(iso: string, now = new Date()): string {
  if (!iso) return "";
  const parsed = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffMs = Math.max(0, now.getTime() - parsed.getTime());
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));

  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;

  const weeks = Math.floor(days / 7);
  if (days < 30) return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;

  const months = Math.floor(days / 30);
  if (days < 365) return months === 1 ? "1 month ago" : `${months} months ago`;

  const years = Math.floor(days / 365);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}
