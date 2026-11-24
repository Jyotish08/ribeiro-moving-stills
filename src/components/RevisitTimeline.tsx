import { VoiceMemoPlayer } from "./VoiceMemoPlayer";
import type { RevisitMemo } from "@/data/artworks";
import { revisitLabel } from "@/data/artworkStore";

/** Vertical timeline of later voice notes, oldest first, under the original memo. */
export function RevisitTimeline({ revisits }: { revisits: RevisitMemo[] }) {
  if (revisits.length === 0) return null;
  return (
    <section aria-labelledby="revisit-heading" className="space-y-5">
      <div className="space-y-1">
        <p id="revisit-heading" className="text-label">
          Replies to your past self
        </p>
        <p className="text-sm text-muted-foreground">Recorded later, listening back. The original above stays untouched.</p>
      </div>
      <ol className="relative border-l border-separator ml-1.5 space-y-6">
        {revisits.map((r) => {
          const label = r.label ?? revisitLabel(r.recordedAt);
          return (
            <li key={r.id} className="relative pl-6">
              <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-accent" aria-hidden />
              <p className="text-xs uppercase tracking-widest text-foreground mb-3">{label}</p>
              <VoiceMemoPlayer
                seed={r.id}
                size="compact"
                label={`revisit note, ${label}`}
                audioUrl={r.audioUrl}
                audioMeta={{ durationSeconds: r.durationSec, recordedAt: r.recordedAt }}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
