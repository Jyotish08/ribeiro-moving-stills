import { useMemo, useState } from "react";
import { GitCompare } from "lucide-react";
import type { Moment, WorkspaceState } from "@/domain/types";

interface VersionComparisonProps {
  moment: Moment;
  state: WorkspaceState;
}

/**
 * Calm side-by-side comparison of selected versions, feedback, and outcomes
 * (no compulsory emotional prompts).
 */
export function VersionComparison({ moment, state }: VersionComparisonProps) {
  const family = moment.versionFamilyId
    ? state.versionFamilies.find((f) => f.id === moment.versionFamilyId)
    : undefined;

  const candidates = useMemo(() => {
    if (family) {
      return state.moments.filter((m) => family.memberMomentIds.includes(m.id));
    }
    return state.moments.filter(
      (m) =>
        m.id === moment.id ||
        moment.parentMomentIds.includes(m.id) ||
        m.parentMomentIds.includes(moment.id),
    );
  }, [family, state.moments, moment]);

  const [leftId, setLeftId] = useState<string>(candidates[0]?.id ?? moment.id);
  const [rightId, setRightId] = useState<string>(
    candidates.length > 1 ? candidates[candidates.length - 1].id : moment.id,
  );

  if (candidates.length < 2) return null;

  const left = candidates.find((c) => c.id === leftId) ?? candidates[0];
  const right = candidates.find((c) => c.id === rightId) ?? candidates[1];

  const renderColumn = (item: Moment, heading: string) => {
    const linked = state.decisions.filter(
      (d) => !d.withdrawn && d.relatedMomentIds.includes(item.id),
    );
    const isCurrent = family?.currentMomentId === item.id;
    return (
      <div className="rounded border border-[var(--ara-hairline)] bg-background p-3.5 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)]">
            {heading}
          </span>
          {isCurrent && (
            <span className="px-1.5 py-0.5 rounded border border-[var(--ara-hairline-hi)] text-[10px] font-mono-meta text-foreground">
              Current
            </span>
          )}
        </div>
        <p className="text-sm font-medium text-foreground">
          {item.title || item.originalFilename || "Untitled"}
        </p>
        {item.body && (
          <p className="text-muted-foreground whitespace-pre-wrap line-clamp-6">
            {item.body}
          </p>
        )}
        {item.originalContext.note && (
          <p className="text-[11px] text-muted-foreground border-l border-[var(--ara-hairline-hi)] pl-2">
            {item.originalContext.note}
          </p>
        )}
        {linked.length > 0 && (
          <div className="pt-2 border-t border-[var(--ara-hairline)] space-y-1">
            {linked.map((d) => (
              <p key={d.id} className="text-[11px] text-muted-foreground">
                <span className="font-mono-meta text-foreground">{d.code}</span>{" "}
                ({d.state}): {d.text}
              </p>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <GitCompare size={13} aria-hidden />
          Then vs Now
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <select
            value={left.id}
            onChange={(e) => setLeftId(e.target.value)}
            aria-label="Earlier version"
            className="h-7 rounded border border-[var(--ara-hairline)] bg-background px-2 text-foreground"
          >
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title || c.originalFilename || c.id}
              </option>
            ))}
          </select>
          <span className="text-muted-foreground">→</span>
          <select
            value={right.id}
            onChange={(e) => setRightId(e.target.value)}
            aria-label="Later version"
            className="h-7 rounded border border-[var(--ara-hairline)] bg-background px-2 text-foreground"
          >
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title || c.originalFilename || c.id}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {renderColumn(left, "Earlier")}
        {renderColumn(right, "Selected")}
      </div>
    </section>
  );
}
