import { useMemo, useState } from "react";
import { ArrowLeft, Check, Copy, Download, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AIHandoff } from "@/components/preparation/AIHandoff";
import { ChangesSince } from "@/components/preparation/ChangesSince";
import { ResolveVersions } from "@/components/preparation/ResolveVersions";
import { compareHandoffs } from "@/domain/compareHandoffs";
import { buildHandoffSnapshot, resolvePreparation } from "@/domain/preparations";
import { extractRequirementsFromText, linkItemToRequirement } from "@/domain/requirements";
import { checkPreparationVersions } from "@/domain/resolveVersions";
import {
  createDomainId,
  type Preparation,
  type PreparationItemKind,
  type PreparationItemRef,
  type Requirement,
  type WorkspaceState,
} from "@/domain/types";
import { toast } from "sonner";

interface PrepareViewProps {
  state: WorkspaceState;
  initialItemIds?: string[];
  onBack: () => void;
  onSaveSetup: (prep: Preparation) => Promise<void>;
}

export function PrepareView({
  state,
  initialItemIds = [],
  onBack,
  onSaveSetup,
}: PrepareViewProps) {
  const [name, setName] = useState(`${state.context.name} Handoff`);
  const [instructions, setInstructions] = useState("");
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [refKind, setRefKind] = useState<PreparationItemKind>("fixed_moment");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(initialItemIds));
  const [shareMode, setShareMode] = useState<"changes_only" | "everything">("everything");
  const [saving, setSaving] = useState(false);

  const draftPrep: Preparation = useMemo(() => {
    const items: PreparationItemRef[] = Array.from(selectedIds).map((targetId) => {
      const m = state.moments.find((x) => x.id === targetId);
      return {
        id: `ref-${targetId}`,
        kind: refKind === "current_version" && m?.versionFamilyId ? "current_version" : "fixed_moment",
        targetId,
        versionFamilyId: m?.versionFamilyId,
        label: m?.title || m?.originalFilename,
      };
    });
    return {
      id: createDomainId("prep-draft"),
      contextId: state.context.id,
      name: name.trim() || "Draft Setup",
      instructionsText: instructions,
      requirements,
      items,
      includeDecisions: true,
      excludePrivate: true,
      excludeSuperseded: true,
      excludeUnrelatedVersions: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [state, name, instructions, requirements, selectedIds, refKind]);

  const preview = useMemo(() => resolvePreparation(state, draftPrep), [state, draftPrep]);
  const versionCheck = useMemo(
    () => checkPreparationVersions(state, draftPrep),
    [state, draftPrep],
  );
  const lastSnapshot = useMemo(
    () =>
      [...state.snapshots].sort((a, b) => b.contextRevision - a.contextRevision)[0],
    [state.snapshots],
  );
  const handoffDiff = useMemo(() => {
    if (!lastSnapshot) return null;
    const candidateSnap = buildHandoffSnapshot(state, draftPrep);
    return compareHandoffs(lastSnapshot, candidateSnap);
  }, [lastSnapshot, state, draftPrep]);

  const outboundMarkdown = useMemo(() => {
    if (shareMode === "changes_only" && handoffDiff) {
      const lines = [
        `# ${draftPrep.name} — Changes Only`,
        `From revision ${handoffDiff.previousRevision} to revision ${handoffDiff.currentRevision}`,
        "",
      ];
      if (handoffDiff.added.length > 0) {
        lines.push("## Added", ...handoffDiff.added.map((i) => `- ${i.title ? `**${i.title}**: ` : ""}${i.summary}`), "");
      }
      if (handoffDiff.changed.length > 0) {
        lines.push("## Changed", ...handoffDiff.changed.map((c) => `- ${c.current.title ? `**${c.current.title}**: ` : ""}${c.current.summary}`), "");
      }
      if (handoffDiff.removed.length > 0) {
        lines.push("## Removed", ...handoffDiff.removed.map((i) => `- ${i.title ? `**${i.title}**: ` : ""}${i.summary}`), "");
      }
      if (handoffDiff.unchanged.length > 0) {
        lines.push(`_${handoffDiff.unchanged.length} unchanged item(s) omitted._`);
      }
      return `${lines.join("\n")}\n`;
    }
    return preview.markdown;
  }, [shareMode, handoffDiff, draftPrep.name, preview.markdown]);

  const handleCheckInstructions = () => {
    const extracted = extractRequirementsFromText(instructions);
    setRequirements(extracted);
    if (extracted.length === 0) {
      toast("No bulleted or numbered checklist items found.");
    } else {
      toast.success(`Found ${extracted.length} checklist item(s).`);
    }
  };

  const toggleMoment = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(outboundMarkdown);
      toast.success("Copied outbound preview.");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const handleDownload = () => {
    const blob = new Blob([outboundMarkdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.context.slug}-handoff.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSetup(draftPrep);
      toast.success("Saved setup for next time.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--ara-hairline)]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={13} />
          Back to Space
        </button>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
            className="text-xs h-8 border-[var(--ara-hairline)]"
          >
            <Save size={13} className="mr-1.5" />
            Save setup for next time
          </Button>
          <Button type="button" size="sm" onClick={() => void handleCopy()} className="text-xs h-8">
            <Copy size={13} className="mr-1.5" />
            Copy
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownload}
            className="text-xs h-8 border-[var(--ara-hairline)]"
          >
            <Download size={13} className="mr-1.5" />
            Save .md
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <ResolveVersions
            check={versionCheck}
            onUseCurrentVersion={(_refId, newMomentId) => {
              setRefKind("current_version");
              setSelectedIds((prev) => new Set([...prev, newMomentId]));
              toast.success("Switched to approved current version.");
            }}
          />

          {handoffDiff && (
            <ChangesSince
              diff={handoffDiff}
              shareMode={shareMode}
              onChangeMode={setShareMode}
            />
          )}

          <AIHandoff state={state} />
          <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Setup name"
              className="w-full h-9 rounded border border-[var(--ara-hairline)] bg-background px-3 text-sm text-foreground"
            />
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={3}
              placeholder="Paste bulleted or numbered instructions to turn into a checklist…"
              className="w-full rounded border border-[var(--ara-hairline)] bg-background px-3 py-2 text-xs text-foreground resize-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="refKind"
                    checked={refKind === "fixed_moment"}
                    onChange={() => setRefKind("fixed_moment")}
                    className="accent-foreground"
                  />
                  Fixed original
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="refKind"
                    checked={refKind === "current_version"}
                    onChange={() => setRefKind("current_version")}
                    className="accent-foreground"
                  />
                  Latest approved version
                </label>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCheckInstructions}
                className="text-xs h-7 border-[var(--ara-hairline)]"
              >
                Check this
              </Button>
            </div>
          </div>

          {requirements.length > 0 && (
            <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-2">
              <h3 className="text-xs font-medium text-foreground">Checklist</h3>
              {requirements.map((req) => {
                const missing = preview.missingRequirements.includes(req.label);
                return (
                  <div key={req.id} className="text-xs space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          missing ? "text-[var(--ara-recording)]" : "text-foreground"
                        }
                      >
                        {missing ? "○" : <Check size={12} className="inline" />}
                      </span>
                      <span className={missing ? "text-muted-foreground" : "text-foreground"}>
                        {req.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 pl-5">
                      {state.moments.slice(0, 6).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setRequirements((prev) =>
                              linkItemToRequirement(prev, req.id, m.id),
                            );
                            setSelectedIds((prev) => new Set([...prev, m.id]));
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground"
                        >
                          + {m.title || m.originalFilename}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-2">
            <h3 className="text-xs font-medium text-foreground">
              Choose materials ({selectedIds.size} selected)
            </h3>
            <div className="space-y-1.5">
              {state.moments.map((m) => {
                const isSelected = selectedIds.has(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex items-center gap-2.5 text-xs p-2 rounded border border-[var(--ara-hairline)] bg-background cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleMoment(m.id)}
                      className="accent-foreground"
                    />
                    <span className="flex-1 truncate text-foreground">
                      {m.title || m.originalFilename || "Untitled item"}
                    </span>
                    <span className="text-[10px] font-mono-meta text-muted-foreground">
                      {m.visibility === "private" ? "private (excluded)" : m.kind}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        {/* Exact outbound preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-medium text-foreground">Exactly what leaves ARA</h3>
            <span className="text-[10px] font-mono-meta text-muted-foreground">
              {preview.excludedCount} excluded
            </span>
          </div>
          <pre className="text-[11px] font-mono-meta leading-relaxed whitespace-pre-wrap bg-background border border-[var(--ara-hairline)] rounded p-3 max-h-[56vh] overflow-y-auto text-foreground/90">
            {outboundMarkdown}
          </pre>
        </div>
      </div>
    </div>
  );
}
