import { useMemo } from "react";
import { Clock } from "lucide-react";
import { getAllEarlierMoments } from "@/domain/lineage";
import type { Moment, WorkspaceState } from "@/domain/types";

interface HistoryThreadProps {
  moment: Moment;
  state: WorkspaceState;
}

interface ThreadEntry {
  id: string;
  at: string;
  kind: string;
  title: string;
  detail?: string;
}

/**
 * Auto-assembled chronological evidence thread built strictly from real
 * updates, decisions, and lineage records (no manual authoring or invented narratives).
 */
export function HistoryThread({ moment, state }: HistoryThreadProps) {
  const timeline = useMemo<ThreadEntry[]>(() => {
    const relatedIds = new Set<string>([
      moment.id,
      ...getAllEarlierMoments(state.moments, moment.id).map((m) => m.id),
    ]);
    const items: ThreadEntry[] = [];

    for (const m of state.moments) {
      if (!relatedIds.has(m.id)) continue;
      items.push({
        id: `mom-${m.id}`,
        at: m.createdAt,
        kind: m.id === moment.id ? "This item" : "Earlier source",
        title: m.title || m.originalFilename || m.kind,
        detail: m.originalContext.note,
      });
      for (const u of m.updates ?? []) {
        items.push({
          id: `upd-${u.id}`,
          at: u.createdAt,
          kind: u.kind.replace(/_/g, " "),
          title: u.label || "Update",
          detail: u.text,
        });
      }
    }

    for (const d of state.decisions) {
      if (!d.relatedMomentIds.some((id) => relatedIds.has(id))) continue;
      items.push({
        id: `dec-${d.id}`,
        at: d.createdAt,
        kind: d.withdrawn ? `${d.code} · withdrawn` : `${d.code} · ${d.state}`,
        title: d.text,
        detail: d.reason ? `Reason: ${d.reason}` : d.evidenceQuote,
      });
    }

    return items.sort((a, b) => a.at.localeCompare(b.at));
  }, [moment, state]);

  if (timeline.length === 0) return null;

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
      <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
        <Clock size={13} aria-hidden />
        History ({timeline.length})
      </h3>
      <ol className="space-y-2.5 border-l border-[var(--ara-hairline-hi)] pl-3.5">
        {timeline.map((entry) => (
          <li key={entry.id} className="text-xs space-y-0.5">
            <p className="text-[10px] font-mono-meta text-[var(--ara-ink-muted)]">
              {entry.kind} · {new Date(entry.at).toLocaleDateString()}
            </p>
            <p className="text-foreground">{entry.title}</p>
            {entry.detail && (
              <p className="text-muted-foreground">{entry.detail}</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
