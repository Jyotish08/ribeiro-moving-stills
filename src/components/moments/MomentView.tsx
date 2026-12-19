import { useState } from "react";
import { ArrowLeft, CheckCircle2, Lock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AudioSelection } from "@/components/media/AudioSelection";
import { TextSelection } from "@/components/media/TextSelection";
import { VersionComparison } from "@/components/moments/VersionComparison";
import { HistoryThread } from "@/components/moments/HistoryThread";
import { PreviousFeedback } from "@/components/moments/PreviousFeedback";
import { getLineageLinks } from "@/domain/lineage";
import type { Moment, SelectionAnchor, WorkspaceState } from "@/domain/types";

interface MomentViewProps {
  moment: Moment;
  state: WorkspaceState;
  onBack: () => void;
  onUseInPrepare: (momentId: string) => void;
  onAddNote: (momentId: string, text: string) => Promise<void>;
  onSaveSelection?: (
    moment: Moment,
    anchor: SelectionAnchor,
    excerpt?: string,
    label?: string,
  ) => Promise<void>;
  onSelectMomentById?: (momentId: string) => void;
}

export function MomentView({
  moment,
  state,
  onBack,
  onUseInPrepare,
  onAddNote,
  onSaveSelection,
  onSelectMomentById,
}: MomentViewProps) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const family = moment.versionFamilyId
    ? state.versionFamilies.find((f) => f.id === moment.versionFamilyId)
    : undefined;
  const isCurrent = family?.currentMomentId === moment.id;

  const lineage = getLineageLinks(state, moment.id);
  const relatedDecisions = state.decisions.filter(
    (d) => !d.withdrawn && d.relatedMomentIds.includes(moment.id),
  );

  const usedInPreps = lineage.usedInPreparations;

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    try {
      await onAddNote(moment.id, note.trim());
      setNote("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft size={13} />
          Back to Space
        </button>
        <Button
          type="button"
          size="sm"
          onClick={() => onUseInPrepare(moment.id)}
          className="text-xs h-8"
        >
          Use this
        </Button>
      </div>

      <div className="rounded-lg border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-medium tracking-[-0.02em] text-foreground">
            {moment.title || moment.originalFilename || "Untitled item"}
          </h2>
          {isCurrent && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--ara-hairline-hi)] text-[10px] font-mono-meta text-foreground">
              <CheckCircle2 size={10} />
              Current approved version
            </span>
          )}
          {moment.visibility === "private" && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--ara-recording)]/50 text-[10px] font-mono-meta text-[var(--ara-recording)]">
              <Lock size={10} />
              Private
            </span>
          )}
        </div>

        <p className="text-[11px] font-mono-meta text-muted-foreground">
          {moment.kind}
          {moment.mimeType ? ` · ${moment.mimeType}` : ""}
          {moment.sizeBytes ? ` · ${(moment.sizeBytes / 1024).toFixed(1)} KB` : ""}
          {` · context timing: ${moment.originalContext.timing}`}
        </p>

        {moment.body &&
          (onSaveSelection ? (
            <TextSelection
              text={moment.body}
              sourceRevision={state.context.revision}
              onKeepPart={async ({ startOffset, endOffset, excerpt, label }) => {
                await onSaveSelection(
                  moment,
                  { kind: "text_range", startOffset, endOffset },
                  excerpt,
                  label,
                );
              }}
            />
          ) : (
            <div className="rounded border border-[var(--ara-hairline)] bg-background p-4 text-sm text-foreground whitespace-pre-wrap">
              {moment.body}
            </div>
          ))}

        {moment.kind === "audio" && onSaveSelection && (
          <AudioSelection
            title={moment.title || moment.originalFilename}
            onKeepPart={async ({ startMs, endMs, excerpt, label }) => {
              await onSaveSelection(
                moment,
                {
                  kind: "audio_range",
                  startMs,
                  endMs,
                  startSec: startMs / 1000,
                  endSec: endMs / 1000,
                },
                excerpt,
                label,
              );
            }}
          />
        )}

        {(lineage.earlier.length > 0 || lineage.derived.length > 0) && (
          <div className="flex flex-wrap gap-3 pt-2 border-t border-[var(--ara-hairline)] text-[11px]">
            {lineage.earlier.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-meta uppercase text-[var(--ara-ink-muted)]">
                  Earlier:
                </span>
                {lineage.earlier.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectMomentById?.(p.id)}
                    className="px-2 py-0.5 rounded border border-[var(--ara-hairline)] hover:border-foreground text-foreground"
                  >
                    {p.title || p.originalFilename || p.id}
                  </button>
                ))}
              </div>
            )}
            {lineage.derived.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-meta uppercase text-[var(--ara-ink-muted)]">
                  Derived:
                </span>
                {lineage.derived.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectMomentById?.(c.id)}
                    className="px-2 py-0.5 rounded border border-[var(--ara-hairline)] hover:border-foreground text-foreground"
                  >
                    {c.title || c.originalFilename || c.id}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {moment.originalContext.note && (
          <div className="space-y-1">
            <p className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)]">
              Original Context
            </p>
            <p className="text-xs text-muted-foreground">{moment.originalContext.note}</p>
          </div>
        )}

        {usedInPreps.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--ara-hairline)]">
            <span className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)] mr-1">
              Used in:
            </span>
            {usedInPreps.map((p) => (
              <span
                key={p.id}
                className="px-2 py-0.5 rounded border border-[var(--ara-hairline)] text-[11px] text-foreground"
              >
                {p.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <PreviousFeedback
        state={state}
        moment={moment}
        draftText={note}
        onJumpToMoment={onSelectMomentById}
      />

      <VersionComparison moment={moment} state={state} />

      <HistoryThread moment={moment} state={state} />

      {relatedDecisions.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-foreground">Related decisions & feedback</h3>
          <div className="space-y-1.5">
            {relatedDecisions.map((d) => (
              <div
                key={d.id}
                className="rounded border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-3 text-xs"
              >
                <p className="text-foreground">{d.text}</p>
                {d.reason && <p className="text-muted-foreground mt-0.5">Reason: {d.reason}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <form
        onSubmit={handleSaveNote}
        className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-2.5"
      >
        <label className="text-xs font-medium text-foreground">Add an update</label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Record a note or decision linked to this item…"
          className="w-full rounded border border-[var(--ara-hairline)] bg-background px-3 py-2 text-xs text-foreground resize-none"
        />
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={saving || !note.trim()}
            className="text-xs h-8"
          >
            <Plus size={13} className="mr-1" />
            Add update
          </Button>
        </div>
      </form>
    </div>
  );
}
