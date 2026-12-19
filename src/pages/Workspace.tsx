import { useCallback, useEffect, useState } from "react";
import { FolderOpen, HardDrive, RefreshCw, AlertTriangle } from "lucide-react";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/capture/Dropzone";
import { SpaceView } from "@/components/spaces/SpaceView";
import { MomentView } from "@/components/moments/MomentView";
import { PrepareView } from "@/components/preparation/PrepareView";
import type { Context, Moment, Preparation, SelectionAnchor, WorkspaceState } from "@/domain/types";
import {
  detectLegacyBrowserStorage,
  type DetectedLegacyBrowserData,
} from "@/lib/migration/browserStorage";
import { migrateSandboxV1ToEvents } from "@/lib/migration/sandboxV1";
import { ImportService, type DroppedItemInput } from "@/services/ImportService";
import { MemoryService } from "@/services/MemoryService";
import { PreparationService } from "@/services/PreparationService";
import {
  getSavedWorkspaceMode,
  resolveRepository,
  saveWorkspaceMode,
  type RepositoryResolution,
} from "@/storage/repositoryFactory";
import { toast } from "sonner";

type SubView = "drop" | "space" | "moment" | "prepare";

export default function Workspace() {
  const [resolution, setResolution] = useState<RepositoryResolution | null>(null);
  const [spaces, setSpaces] = useState<Context[]>([]);
  const [activeState, setActiveState] = useState<WorkspaceState | null>(null);
  const [subView, setSubView] = useState<SubView>("drop");
  const [selectedMomentId, setSelectedMomentId] = useState<string | null>(null);
  const [prepareInitialIds, setPrepareInitialIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [legacyData, setLegacyData] = useState<DetectedLegacyBrowserData | null>(null);

  const loadWorkspace = useCallback(async (preferredMode?: "browser" | "connected") => {
    const mode = preferredMode ?? getSavedWorkspaceMode();
    const res = await resolveRepository(mode);
    setResolution(res);
    if (!res.repository) {
      setSpaces([]);
      setActiveState(null);
      return;
    }
    const list = await res.repository.listContexts();
    setSpaces(list);
    if (list.length > 0) {
      const nextState = await res.repository.getState(list[0].id);
      setActiveState(nextState);
    } else {
      setActiveState(null);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
    setLegacyData(detectLegacyBrowserStorage());
  }, [loadWorkspace]);

  const handleImport = async (items: DroppedItemInput[]) => {
    if (!resolution?.repository) return;
    setBusy(true);
    try {
      const importer = new ImportService(resolution.repository);
      const result = await importer.importItems(
        items,
        subView === "space" ? activeState?.context.id : undefined,
      );
      setActiveState(result.state);
      const list = await resolution.repository.listContexts();
      setSpaces(list);
      setSubView("space");
      toast.success(`Saved ${result.addedMoments.length} item(s).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save items.");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectSpace = async (id: string) => {
    if (!resolution?.repository) return;
    const nextState = await resolution.repository.getState(id);
    if (nextState) {
      setActiveState(nextState);
      setSubView("space");
    }
  };

  const handleSetCurrentVersion = async (
    label: string,
    memberIds: string[],
    currentId: string,
  ) => {
    if (!resolution?.repository || !activeState) return;
    const service = new MemoryService(resolution.repository);
    const next = await service.setCurrentVersion(
      activeState.context.id,
      label,
      memberIds,
      currentId,
    );
    setActiveState(next);
    toast.success(`Marked approved version for "${label}".`);
  };

  const handleAddNoteToMoment = async (momentId: string, text: string) => {
    if (!resolution?.repository || !activeState) return;
    const service = new MemoryService(resolution.repository);
    const next = await service.addDecision(activeState.context.id, {
      state: "confirmed",
      text,
      relatedMomentIds: [momentId],
    });
    setActiveState(next);
    toast.success("Added update.");
  };

  const handleSaveSelection = async (
    moment: Moment,
    anchor: SelectionAnchor,
    excerpt?: string,
    label?: string,
  ) => {
    if (!resolution?.repository || !activeState) return;
    const service = new MemoryService(resolution.repository);
    const res = await service.saveSelection(activeState.context.id, {
      moment,
      anchor,
      excerpt,
      label,
    });
    setActiveState(res.state);
    toast.success("Kept this part for reuse.");
  };

  const handleReviveCold = async (entryCodeOrId: string) => {
    if (!resolution?.repository || !activeState) return;
    const service = new MemoryService(resolution.repository);
    const next = await service.reviveColdDecision(activeState.context.id, entryCodeOrId);
    setActiveState(next);
    toast.success(`Brought ${entryCodeOrId} back into active memory.`);
  };

  const handleCreateDerivedMoment = async (parentMomentIds: string[]) => {
    if (!resolution?.repository || !activeState) return;
    const service = new MemoryService(resolution.repository);
    const res = await service.createDerivedMoment(activeState.context.id, {
      title: `Combined note (${parentMomentIds.length} sources)`,
      parentMomentIds,
      kind: "mixed",
    });
    setActiveState(res.state);
    setSelectedMomentId(res.moment.id);
    setSubView("moment");
    toast.success("Created derived item linking source Moments.");
  };

  const handleSaveSetup = async (prep: Preparation) => {
    if (!resolution?.repository || !activeState) return;
    const prepService = new PreparationService(resolution.repository);
    const res = await prepService.savePreparation(activeState.context.id, {
      name: prep.name,
      objective: prep.objective,
      instructionsText: prep.instructionsText,
      requirements: prep.requirements,
      items: prep.items,
      includeDecisions: prep.includeDecisions,
      excludePrivate: prep.excludePrivate,
      excludeSuperseded: prep.excludeSuperseded,
      excludeUnrelatedVersions: prep.excludeUnrelatedVersions,
    });
    setActiveState(res.state);
  };

  const handleImportLegacyBrowser = async () => {
    if (!resolution?.repository || !legacyData) return;
    setBusy(true);
    try {
      for (const item of legacyData.contexts) {
        const existingState = await resolution.repository.getState(item.context.id);
        const existingDecisionIds = new Set(
          (existingState?.decisions ?? []).map((d) => d.id),
        );
        const events = migrateSandboxV1ToEvents(item.context, item.entries, {
          existingContext: Boolean(existingState),
          existingDecisionIds,
        });
        if (events.length === 0) continue;
        await resolution.repository.commit({
          contextId: item.context.id,
          expectedRevision: existingState?.context.revision ?? 0,
          author: "migration",
          summary: `Imported legacy browser context "${item.context.name}"`,
          events,
        });
      }
      setLegacyData(null);
      await loadWorkspace();
      toast.success("Imported previous browser data.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Migration failed.");
    } finally {
      setBusy(false);
    }
  };

  const selectedMoment: Moment | undefined =
    selectedMomentId && activeState
      ? activeState.moments.find((m) => m.id === selectedMomentId)
      : undefined;

  return (
    <Layout>
      <div className="container-wide py-8 md:py-12 space-y-6">
        {/* Top bar with honest storage label */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--ara-hairline)]">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-headline">Workspace</h1>
            {resolution && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono-meta border border-[var(--ara-hairline)] text-muted-foreground">
                {resolution.mode === "connected" ? (
                  <FolderOpen size={11} aria-hidden />
                ) : (
                  <HardDrive size={11} aria-hidden />
                )}
                <span>{resolution.label}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {spaces.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSubView(subView === "drop" ? "space" : "drop")}
                className="text-xs h-8 border-[var(--ara-hairline)]"
              >
                {subView === "drop" ? "View Space" : "Drop more items"}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = resolution?.mode === "connected" ? "browser" : "connected";
                saveWorkspaceMode(next);
                void loadWorkspace(next);
              }}
              className="text-xs h-8 text-muted-foreground hover:text-foreground"
            >
              Switch to {resolution?.mode === "connected" ? "device" : "connected folder"}
            </Button>
          </div>
        </div>

        {/* Connected storage unavailable banner (NEVER silently falls back) */}
        {resolution?.unavailable && (
          <div className="rounded-md border border-[var(--ara-recording)] bg-[var(--ara-surface)] p-5 space-y-3">
            <p className="text-sm font-medium text-[var(--ara-recording)] flex items-center gap-2">
              <AlertTriangle size={15} />
              Your connected storage is unavailable
            </p>
            <p className="text-xs text-muted-foreground">
              ARA will not silently switch to a separate browser ledger. Start the local server to reconnect, or explicitly open a separate local workspace.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void loadWorkspace("connected")}
                className="text-xs h-8"
              >
                <RefreshCw size={13} className="mr-1.5" />
                Try again
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  saveWorkspaceMode("browser");
                  void loadWorkspace("browser");
                }}
                className="text-xs h-8 border-[var(--ara-hairline)]"
              >
                Open a separate local workspace
              </Button>
            </div>
          </div>
        )}

        {/* Legacy localStorage detection banner */}
        {legacyData && !resolution?.unavailable && (
          <div className="rounded-md border border-[var(--ara-hairline-hi)] bg-[var(--ara-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <p className="font-medium text-foreground">We found previous browser data</p>
              <p className="text-muted-foreground">
                {legacyData.contexts.length} context(s) and {legacyData.totalEntries} item(s) saved in legacy browser storage.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void handleImportLegacyBrowser()}
                className="text-xs h-8"
              >
                Import into Workspace
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setLegacyData(null)}
                className="text-xs h-8"
              >
                Later
              </Button>
            </div>
          </div>
        )}

        {/* Space selector pills */}
        {spaces.length > 1 && subView === "space" && (
          <div className="flex flex-wrap gap-2">
            {spaces.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void handleSelectSpace(s.id)}
                className={
                  activeState?.context.id === s.id
                    ? "px-2.5 py-1 rounded text-xs bg-foreground text-background"
                    : "px-2.5 py-1 rounded text-xs border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground"
                }
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {/* Primary views */}
        {!resolution?.unavailable && (
          <>
            {(subView === "drop" || !activeState) && (
              <Dropzone busy={busy} onImport={handleImport} />
            )}

            {subView === "space" && activeState && (
              <SpaceView
                state={activeState}
                repository={resolution?.repository}
                storageMode={resolution?.mode === "connected" ? "connected" : "browser"}
                onOpenPrepare={(initialIds) => {
                  setPrepareInitialIds(initialIds ?? []);
                  setSubView("prepare");
                }}
                onSelectMoment={(m) => {
                  setSelectedMomentId(m.id);
                  setSubView("moment");
                }}
                onSetCurrentVersion={handleSetCurrentVersion}
                onReviveCold={handleReviveCold}
                onCreateDerivedMoment={handleCreateDerivedMoment}
                onRefreshSpace={async () => {
                  await loadWorkspace();
                }}
              />
            )}

            {subView === "moment" && activeState && selectedMoment && (
              <MomentView
                moment={selectedMoment}
                state={activeState}
                onBack={() => setSubView("space")}
                onUseInPrepare={(id) => {
                  setPrepareInitialIds([id]);
                  setSubView("prepare");
                }}
                onAddNote={handleAddNoteToMoment}
                onSaveSelection={handleSaveSelection}
                onSelectMomentById={(id) => setSelectedMomentId(id)}
              />
            )}

            {subView === "prepare" && activeState && (
              <PrepareView
                state={activeState}
                initialItemIds={prepareInitialIds}
                onBack={() => setSubView("space")}
                onSaveSetup={handleSaveSetup}
              />
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
