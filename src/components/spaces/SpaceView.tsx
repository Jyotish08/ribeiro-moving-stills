import { useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, FileText, Image as ImageIcon, Layers, Music, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectionTray } from "@/components/media/SelectionTray";
import { DecisionReview } from "@/components/review/DecisionReview";
import { StorageHealth, type BackupStatus } from "@/components/settings/StorageHealth";
import { PortableTransfer } from "@/components/settings/PortableTransfer";
import { AdvancedDrawer } from "@/components/settings/AdvancedDrawer";
import { getActiveDecisions } from "@/domain/decisions";
import { analyzeIntake } from "@/domain/moments";
import { buildQuickMarkdown } from "@/domain/projections";
import type { MaterialSelection, Moment, MomentKind, WorkspaceState } from "@/domain/types";
import type { MemoryRepository } from "@/storage/MemoryRepository";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type MaterialFilter = "all" | "file" | "image" | "audio" | "note";

interface SpaceViewProps {
  state: WorkspaceState;
  repository?: MemoryRepository | null;
  storageMode?: "browser" | "connected";
  onOpenPrepare: (initialSelectionIds?: string[]) => void;
  onSelectMoment: (moment: Moment) => void;
  onSetCurrentVersion?: (label: string, memberIds: string[], currentId: string) => Promise<void>;
  onReviveCold?: (entryCodeOrId: string) => Promise<void>;
  onCreateDerivedMoment?: (parentMomentIds: string[]) => Promise<void>;
  onRefreshSpace?: () => Promise<void>;
}

const FILTER_OPTIONS: Array<{ id: MaterialFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "file", label: "Files" },
  { id: "image", label: "Images" },
  { id: "audio", label: "Audio" },
  { id: "note", label: "Notes" },
];

function kindIcon(kind: MomentKind) {
  switch (kind) {
    case "image":
      return <ImageIcon size={13} aria-hidden />;
    case "audio":
      return <Music size={13} aria-hidden />;
    case "note":
      return <FileText size={13} aria-hidden />;
    default:
      return <Layers size={13} aria-hidden />;
  }
}

export function SpaceView({
  state,
  repository,
  storageMode = "browser",
  onOpenPrepare,
  onSelectMoment,
  onSetCurrentVersion,
  onReviveCold,
  onCreateDerivedMoment,
  onRefreshSpace,
}: SpaceViewProps) {
  const [filter, setFilter] = useState<MaterialFilter>("all");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showStorageSettings, setShowStorageSettings] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatus>("none");

  const analysis = useMemo(() => analyzeIntake(state.moments), [state.moments]);
  const activeDecisions = useMemo(
    () => getActiveDecisions(state.decisions, { includePrivate: false, includeCold: false }),
    [state.decisions],
  );

  const filteredMoments = useMemo(() => {
    if (filter === "all") return state.moments;
    return state.moments.filter((m) => m.kind === filter);
  }, [state.moments, filter]);

  const copyForAi = async () => {
    try {
      await navigator.clipboard.writeText(buildQuickMarkdown(state));
      toast.success("Copied Space summary for AI.");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Space header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--ara-hairline)]">
        <div>
          <h2 className="text-xl font-medium tracking-[-0.02em] text-foreground">
            {state.context.name}
          </h2>
          {state.context.objective && (
            <p className="text-xs text-muted-foreground mt-0.5">{state.context.objective}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => onOpenPrepare()} className="text-xs h-8">
            <Sparkles size={13} className="mr-1.5" />
            Prepare
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void copyForAi()}
            className="text-xs h-8 border-[var(--ara-hairline)]"
          >
            <Copy size={13} className="mr-1.5" />
            Use with AI
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowStorageSettings((v) => !v)}
            className="text-xs h-8 text-muted-foreground hover:text-foreground"
          >
            {showStorageSettings ? "Hide storage" : "Storage"}
          </Button>
        </div>
      </div>

      {/* Collapsible storage health & portable transfer */}
      {showStorageSettings && (
        <div className="space-y-3">
          <StorageHealth mode={storageMode} backupStatus={backupStatus} />
          {repository && onRefreshSpace && (
            <PortableTransfer
              repo={repository}
              contextId={state.context.id}
              contextName={state.context.name}
              onImported={onRefreshSpace}
              onBackupStateChange={setBackupStatus}
            />
          )}
        </div>
      )}

      {/* Optional power-user Advanced settings (MCP, disclosure receipts, folder export) */}
      <AdvancedDrawer
        repo={repository}
        contextId={state.context.id}
        contextSlug={state.context.slug}
        receipts={[]}
        proposals={[]}
        onApproveProposal={async () => {}}
        onDismissProposal={async () => {}}
      />

      {/* Decision review (conflicts, supersession issues, cold history) */}
      <DecisionReview state={state} onReviveCold={onReviveCold} />

      {/* Saved reusable parts tray */}
      <SelectionTray
        selections={state.selections}
        onBundleToPrepare={(sels: MaterialSelection[]) =>
          onOpenPrepare(sels.map((s) => s.momentId))
        }
        onCreateDerivedMoment={
          onCreateDerivedMoment
            ? (parentIds) => {
                void onCreateDerivedMoment(parentIds);
              }
            : undefined
        }
      />

      {/* Intake summary: exact duplicates + possible versions */}
      {(analysis.exactDuplicates.length > 0 || analysis.possibleVersions.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {analysis.exactDuplicates.map((group) => (
            <div
              key={group.assetHash}
              className="rounded-md border border-[var(--ara-hairline-hi)] bg-[var(--ara-surface)] p-3.5 text-xs space-y-1.5"
            >
              <p className="font-medium text-foreground">
                Exact duplicate ({group.moments.length} copies)
              </p>
              <p className="text-muted-foreground">
                {group.moments.map((m) => m.originalFilename || m.title).join(" · ")}
              </p>
            </div>
          ))}

          {analysis.possibleVersions.map((group) => (
            <div
              key={group.stem}
              className="rounded-md border border-[var(--ara-recording)]/50 bg-[var(--ara-surface)] p-3.5 text-xs space-y-2"
            >
              <p className="font-medium text-foreground flex items-center gap-1.5">
                <AlertTriangle size={13} className="text-[var(--ara-recording)]" />
                Possible versions: {group.stem}
              </p>
              <p className="text-muted-foreground">{group.reason}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.moments.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      onSetCurrentVersion?.(
                        group.stem,
                        group.moments.map((x) => x.id),
                        m.id,
                      )
                    }
                    className="px-2 py-0.5 rounded border border-[var(--ara-hairline)] hover:border-foreground text-[11px] text-foreground transition-colors"
                  >
                    Mark “{m.originalFilename || m.title}” current
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* What matters now */}
      {activeDecisions.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-foreground">What matters now</h3>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              {showAdvanced ? "Hide technical details" : "Show details"}
            </button>
          </div>
          <div className="space-y-1.5">
            {activeDecisions.map((d) => (
              <div
                key={d.id}
                className="rounded border border-[var(--ara-hairline)] bg-[var(--ara-surface)] px-3 py-2 text-xs flex items-start gap-2"
              >
                <span className="mt-0.5 text-[var(--ara-ink-muted)]">
                  <Check size={12} aria-hidden />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-foreground">{d.text}</p>
                  {d.reason && (
                    <p className="text-muted-foreground mt-0.5">Reason: {d.reason}</p>
                  )}
                  {showAdvanced && (
                    <p className="text-[10px] font-mono-meta text-[var(--ara-ink-muted)] mt-1">
                      {d.code} · {d.state} · {d.visibility} · rev {d.revision}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Materials filter bar + grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={cn(
                "px-2.5 py-1 rounded text-[11px] border transition-colors",
                filter === opt.id
                  ? "bg-foreground text-background border-foreground"
                  : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
          <span className="ml-auto text-[11px] font-mono-meta text-muted-foreground">
            {filteredMoments.length} item(s)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredMoments.map((m) => {
            const family = m.versionFamilyId
              ? state.versionFamilies.find((f) => f.id === m.versionFamilyId)
              : undefined;
            const isCurrent = family?.currentMomentId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMoment(m)}
                className="text-left rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] hover:border-[var(--ara-hairline-hi)] p-3.5 space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 capitalize">
                    {kindIcon(m.kind)}
                    {m.kind}
                  </span>
                  {isCurrent && (
                    <span className="px-1.5 py-0.5 rounded border border-[var(--ara-hairline-hi)] text-[10px] font-mono-meta text-foreground">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium text-foreground truncate">
                  {m.title || m.originalFilename || "Untitled item"}
                </p>
                {m.body && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{m.body}</p>
                )}
                {m.visibility === "private" && (
                  <span className="inline-block text-[10px] font-mono-meta text-[var(--ara-recording)]">
                    Private (excluded from share)
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
