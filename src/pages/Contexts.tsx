import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Inbox,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Terminal,
  Upload,
} from "lucide-react";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { PendingReviewSheet } from "@/components/memory/PendingReviewSheet";
import { useArtworks } from "@/data/artworkStore";
import { compileBundle } from "@/lib/memory/compiler";
import { detectMemoryConnection, type MemoryConnectionState } from "@/lib/memory/memoryStore";
import { generateUpdatePrompt } from "@/lib/memory/pullback";
import {
  STATE_ORDER,
  type BundleMode,
  type Context,
  type DeliveryReceipt,
  type EvidenceDelivery,
  type LedgerEntry,
  type LedgerState,
  type NewEntryInput,
  type PendingUpdateRecord,
} from "@/lib/memory/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const STATE_LABELS: Record<LedgerState, string> = {
  confirmed: "Confirmed",
  rejected: "Rejected",
  exploring: "Exploring",
  evidence: "Evidence",
};

const DELIVERY_LABELS: Record<EvidenceDelivery, string> = {
  excerpt_included: "excerpt_included",
  file_attached: "file_attached",
  reference_only: "reference_only",
};

export default function Contexts() {
  const artworks = useArtworks();
  const artworkById = useMemo(
    () => new Map(artworks.map((a) => [a.id, a])),
    [artworks],
  );

  const [conn, setConn] = useState<MemoryConnectionState | null>(null);
  const [contexts, setContexts] = useState<Context[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [pending, setPending] = useState<PendingUpdateRecord[]>([]);
  const [receipts, setReceipts] = useState<DeliveryReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Create context inline state
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newObjective, setNewObjective] = useState("");

  // Quick capture entry state
  const [entryState, setEntryState] = useState<LedgerState>("confirmed");
  const [entryText, setEntryText] = useState("");
  const [entryReason, setEntryReason] = useState("");
  const [entryQuote, setEntryQuote] = useState("");
  const [entryDelivery, setEntryDelivery] = useState<EvidenceDelivery>("reference_only");
  const [entryKey, setEntryKey] = useState("");
  const [entrySupersedes, setEntrySupersedes] = useState("");
  const [entryRequired, setEntryRequired] = useState(false);
  const [entryMomentId, setEntryMomentId] = useState("");

  // Bundle preview
  const [bundleMode, setBundleMode] = useState<BundleMode>("quick");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sheets / collapsible
  const [pendingOpen, setPendingOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showWithdrawn, setShowWithdrawn] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeContext = useMemo(
    () => contexts.find((c) => c.slug === selectedSlug || c.id === selectedSlug) ?? null,
    [contexts, selectedSlug],
  );

  const loadContextDetails = useCallback(
    async (connection: MemoryConnectionState, ctxSlug: string) => {
      const [nextEntries, nextPending, nextReceipts] = await Promise.all([
        connection.store.getEntries(ctxSlug),
        connection.store.getPending(ctxSlug),
        connection.store.getDeliveryReceipts(ctxSlug, 10),
      ]);
      setEntries(nextEntries);
      setPending(nextPending);
      setReceipts(nextReceipts);
    },
    [],
  );

  const refreshAll = useCallback(
    async (preferredSlug?: string) => {
      setLoading(true);
      try {
        const nextConn = await detectMemoryConnection();
        setConn(nextConn);
        const list = await nextConn.store.listContexts();
        setContexts(list);

        const targetSlug =
          preferredSlug && list.some((c) => c.slug === preferredSlug)
            ? preferredSlug
            : selectedSlug && list.some((c) => c.slug === selectedSlug)
              ? selectedSlug
              : list[0]?.slug ?? "";

        setSelectedSlug(targetSlug);
        if (targetSlug) {
          await loadContextDetails(nextConn, targetSlug);
        } else {
          setEntries([]);
          setPending([]);
          setReceipts([]);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load contexts.");
      } finally {
        setLoading(false);
      }
    },
    [selectedSlug, loadContextDetails],
  );

  useEffect(() => {
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectContext = async (slug: string) => {
    setSelectedSlug(slug);
    if (!conn || !slug) return;
    try {
      await loadContextDetails(conn, slug);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to switch context.");
    }
  };

  const handleCreateContext = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conn || !newName.trim()) return;
    setBusy(true);
    try {
      const created = await conn.store.createContext(newName.trim(), undefined, newObjective.trim() || undefined);
      setNewName("");
      setNewObjective("");
      setCreating(false);
      await refreshAll(created.slug);
      toast.success(`Created context "${created.name}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create context.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conn || !activeContext || !entryText.trim()) return;
    if (entryState === "rejected" && !entryReason.trim()) {
      toast.error("Rejected entries require a reason.");
      return;
    }

    const linkedArtwork = entryMomentId ? artworkById.get(entryMomentId) : undefined;

    const input: NewEntryInput = {
      state: entryState,
      text: entryText.trim(),
      ...(entryState === "rejected" && entryReason.trim() ? { reason: entryReason.trim() } : {}),
      ...(entryState === "evidence" ? { delivery: entryDelivery } : {}),
      ...(entryState === "evidence" && entryQuote.trim() ? { evidenceQuote: entryQuote.trim() } : {}),
      ...(entryKey.trim() ? { decisionKey: entryKey.trim() } : {}),
      ...(entrySupersedes.trim() ? { supersedes: entrySupersedes.trim().toUpperCase() } : {}),
      ...(entryRequired ? { required: true } : {}),
      ...(linkedArtwork
        ? {
            momentIds: [linkedArtwork.id],
            evidenceRefs: [
              {
                momentId: linkedArtwork.id,
                title: linkedArtwork.title,
                delivery: entryState === "evidence" ? entryDelivery : "reference_only",
              },
            ],
          }
        : {}),
      origin: "user",
    };

    setBusy(true);
    try {
      const res = await conn.store.appendEntries(activeContext.slug, [input], {
        expectedRevision: activeContext.revision,
      });
      setEntries(res.entries);
      setContexts((prev) =>
        prev.map((c) => (c.id === res.context.id ? res.context : c)),
      );
      setEntryText("");
      setEntryReason("");
      setEntryQuote("");
      setEntryKey("");
      setEntrySupersedes("");
      setEntryRequired(false);
      setEntryMomentId("");
      toast.success(`Added ${res.appended[0]?.id ?? "entry"} (REV ${res.context.revision}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add entry.");
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (entryId: string) => {
    if (!conn || !activeContext) return;
    setBusy(true);
    try {
      const res = await conn.store.withdrawEntry(activeContext.slug, entryId);
      setEntries(res.entries);
      setContexts((prev) => prev.map((c) => (c.id === res.context.id ? res.context : c)));
      toast.success(`Withdrew ${entryId}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not withdraw entry.");
    } finally {
      setBusy(false);
    }
  };

  const handleReinstate = async (entryId: string) => {
    if (!conn || !activeContext) return;
    setBusy(true);
    try {
      const res = await conn.store.reinstateEntry(activeContext.slug, entryId);
      setEntries(res.entries);
      setContexts((prev) => prev.map((c) => (c.id === res.context.id ? res.context : c)));
      toast.success(`Reinstated ${entryId}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reinstate entry.");
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePending = async (pendingIds: string[]) => {
    if (!conn || !activeContext) return;
    setBusy(true);
    try {
      const res = await conn.store.commitPending(activeContext.slug, pendingIds, {
        expectedRevision: activeContext.revision,
      });
      await loadContextDetails(conn, activeContext.slug);
      setContexts((prev) => prev.map((c) => (c.id === res.context.id ? res.context : c)));
      toast.success(`Committed ${res.appended.length} proposal(s) → REV ${res.context.revision}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to approve pending updates.");
    } finally {
      setBusy(false);
    }
  };

  const handleRejectPending = async (pendingIds: string[]) => {
    if (!conn || !activeContext) return;
    setBusy(true);
    try {
      const res = await conn.store.rejectPending(activeContext.slug, pendingIds);
      setPending(res.remainingPending);
      toast.success(`Dismissed ${res.rejectedCount} proposal(s).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to dismiss pending updates.");
    } finally {
      setBusy(false);
    }
  };

  const compiled = useMemo(() => {
    if (!activeContext) return null;
    return compileBundle(activeContext, entries, bundleMode);
  }, [activeContext, entries, bundleMode]);

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1800);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Clipboard unavailable.");
    }
  };

  const downloadFile = (filename: string, content: string, mime = "text/markdown") => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJsonl = async () => {
    if (!conn || !activeContext) return;
    try {
      const jsonl = await conn.store.exportJsonl(activeContext.slug);
      downloadFile(`${activeContext.slug}.jsonl`, jsonl, "application/x-ndjson");
      toast.success(`Exported ${activeContext.slug}.jsonl`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const handleImportJsonl = async (file: File) => {
    if (!conn) return;
    setBusy(true);
    try {
      const text = await file.text();
      const snapshot = await conn.store.importJsonl(text);
      await refreshAll(snapshot.context.slug);
      toast.success(`Imported "${snapshot.context.name}" (${snapshot.entries.length} entries).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  const groupedEntries = useMemo(() => {
    const map: Record<LedgerState, LedgerEntry[]> = {
      confirmed: [],
      rejected: [],
      exploring: [],
      evidence: [],
    };
    for (const e of entries) {
      if (e.withdrawn && !showWithdrawn) continue;
      map[e.state].push(e);
    }
    return map;
  }, [entries, showWithdrawn]);

  const mcpSnippet = useMemo(() => {
    const dir = conn?.health?.memoryDir ?? "$env:USERPROFILE\\.ara-memory";
    return `# Start local ARA Memory + MCP server\n$env:ARA_MEMORY_DIR="${dir}"\nnpm run mcp:http\n\n# MCP endpoint (Streamable HTTP)\n# http://127.0.0.1:3333/mcp`;
  }, [conn?.health?.memoryDir]);

  return (
    <Layout>
      <div className="container-wide py-8 md:py-12 space-y-8">
        {/* Top bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[var(--ara-hairline)]">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-headline">Contexts</h1>
              {conn && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono-meta border",
                    conn.mode === "live"
                      ? "border-[var(--ara-hairline-hi)] text-foreground bg-[var(--ara-surface)]"
                      : "border-[var(--ara-hairline)] text-muted-foreground",
                  )}
                  title={
                    conn.mode === "live"
                      ? "Connected to your local ~/.ara-memory folder via the MCP server"
                      : "Local server unreachable — storing contexts privately in this browser's IndexedDB"
                  }
                >
                  {conn.mode === "live" ? (
                    <FolderOpen size={11} aria-hidden />
                  ) : (
                    <HardDrive size={11} aria-hidden />
                  )}
                  <span>{conn.mode === "live" ? "Live Folder" : "Browser Local"}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground max-w-xl">
              Durable decisions, open questions, and evidence compiled for any AI session — synced with your local folder when the MCP server is running, or kept privately in this browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPendingOpen(true)}
              disabled={!activeContext}
              className={cn(
                "text-xs h-8 border-[var(--ara-hairline)]",
                pending.length > 0 && "border-[var(--ara-recording)] text-[var(--ara-recording)]",
              )}
            >
              <Inbox size={13} className="mr-1.5" />
              Pending ({pending.length})
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleExportJsonl()}
              disabled={!activeContext}
              className="text-xs h-8 border-[var(--ara-hairline)]"
            >
              <Download size={13} className="mr-1.5" />
              Export
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              className="text-xs h-8 border-[var(--ara-hairline)]"
            >
              <Upload size={13} className="mr-1.5" />
              Import
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jsonl,application/x-ndjson,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleImportJsonl(file);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void refreshAll()}
              disabled={loading}
              className="text-xs h-8"
              aria-label="Refresh contexts"
            >
              <RefreshCw size={13} className={cn(loading && "animate-spin")} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="text-xs h-8 text-muted-foreground hover:text-foreground"
            >
              <Terminal size={13} className="mr-1.5" />
              AI Sync / Advanced
              {advancedOpen ? (
                <ChevronUp size={13} className="ml-1" />
              ) : (
                <ChevronDown size={13} className="ml-1" />
              )}
            </Button>
          </div>
        </div>

        {/* Collapsible AI Sync / Advanced drawer */}
        {advancedOpen && (
          <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-5 space-y-4 animate-fade-in">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)] mb-1">
                  Storage Mode
                </p>
                <p className="text-foreground">
                  {conn?.mode === "live" ? "Live Folder (Disk via MCP HTTP)" : "Browser Local (IndexedDB fallback)"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)] mb-1">
                  Active Directory
                </p>
                <p className="font-mono-meta text-foreground break-all">
                  {conn?.health?.memoryDir ?? "Unavailable while offline"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)] mb-1">
                  MCP Endpoint
                </p>
                <p className="font-mono-meta text-foreground">
                  {conn?.health?.mcpUrl ?? "http://127.0.0.1:3333/mcp (offline)"}
                  {conn?.health ? ` · auth=${conn.health.authRequired ? "ON" : "OFF"}` : ""}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)]">
                  PowerShell Quick Start
                </p>
                <button
                  type="button"
                  onClick={() => void copyText("Snippet", mcpSnippet)}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  <Copy size={11} />
                  {copiedKey === "Snippet" ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="text-[11px] font-mono-meta bg-background border border-[var(--ara-hairline)] rounded p-3 overflow-x-auto text-muted-foreground">
                {mcpSnippet}
              </pre>
            </div>

            {receipts.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--ara-hairline)]">
                <p className="text-[10px] font-mono-meta uppercase text-[var(--ara-ink-muted)]">
                  Recent Delivery Receipts
                </p>
                <div className="space-y-1">
                  {receipts.slice(0, 5).map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-meta text-muted-foreground"
                    >
                      <span>
                        {r.client} · {r.mode} · REV {r.revision} ({r.includedIds.length} items)
                      </span>
                      <span>{new Date(r.timestamp).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Context switcher bar */}
        <div className="flex flex-wrap items-center gap-2">
          {contexts.map((ctx) => (
            <button
              key={ctx.id}
              type="button"
              onClick={() => void handleSelectContext(ctx.slug)}
              className={cn(
                "px-3 py-1.5 rounded-md border text-xs transition-colors flex items-center gap-2",
                activeContext?.slug === ctx.slug
                  ? "bg-foreground text-background border-foreground"
                  : "bg-[var(--ara-surface)] text-foreground border-[var(--ara-hairline)] hover:border-[var(--ara-hairline-hi)]",
              )}
            >
              <span>{ctx.name}</span>
              <span className="font-mono-meta text-[10px] opacity-70">REV {ctx.revision}</span>
            </button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCreating((v) => !v)}
            className="text-xs h-8 border-[var(--ara-hairline)]"
          >
            <Plus size={13} className="mr-1" />
            New Context
          </Button>
        </div>

        {/* Create new context form */}
        {creating && (
          <form
            onSubmit={handleCreateContext}
            className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
          >
            <div className="flex-1 space-y-1">
              <label className="text-[11px] text-muted-foreground">Context name</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. ARA Product Strategy"
                required
                className="w-full h-9 rounded border border-[var(--ara-hairline)] bg-background px-3 text-xs text-foreground"
              />
            </div>
            <div className="flex-1 space-y-1">
              <label className="text-[11px] text-muted-foreground">Objective (optional, used in Handoff)</label>
              <input
                type="text"
                value={newObjective}
                onChange={(e) => setNewObjective(e.target.value)}
                placeholder="What is the immediate goal?"
                className="w-full h-9 rounded border border-[var(--ara-hairline)] bg-background px-3 text-xs text-foreground"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" disabled={busy} className="h-9 text-xs">
                Create
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCreating(false)}
                className="h-9 text-xs"
              >
                Cancel
              </Button>
            </div>
          </form>
        )}

        {/* Empty state */}
        {!loading && !activeContext && (
          <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-12 text-center space-y-4">
            <p className="text-sm text-foreground">No contexts yet.</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Create your first context to keep confirmed decisions, rejected paths, open questions, and Moment references in one place.
            </p>
            <div className="flex justify-center gap-3">
              <Button size="sm" onClick={() => setCreating(true)} className="text-xs">
                <Plus size={13} className="mr-1.5" />
                Create Context
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs border-[var(--ara-hairline)]"
              >
                <Upload size={13} className="mr-1.5" />
                Import .jsonl
              </Button>
            </div>
          </div>
        )}

        {/* Main 2-column Workspace */}
        {activeContext && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Quick capture + Ledger */}
            <div className="lg:col-span-7 space-y-6">
              {/* Quick capture form */}
              <form
                onSubmit={handleAddEntry}
                className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {STATE_ORDER.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEntryState(st)}
                      className={cn(
                        "px-2.5 py-1 rounded text-[11px] font-mono-meta border transition-colors",
                        entryState === st
                          ? "bg-foreground text-background border-foreground"
                          : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {STATE_LABELS[st]}
                    </button>
                  ))}
                  <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={entryRequired}
                      onChange={(e) => setEntryRequired(e.target.checked)}
                      className="accent-foreground"
                    />
                    Required
                  </label>
                </div>

                <textarea
                  value={entryText}
                  onChange={(e) => setEntryText(e.target.value)}
                  rows={2}
                  placeholder={`Add a ${entryState} item to ${activeContext.name}…`}
                  className="w-full rounded border border-[var(--ara-hairline)] bg-background px-3 py-2 text-sm text-foreground resize-none"
                />

                {entryState === "rejected" && (
                  <input
                    type="text"
                    value={entryReason}
                    onChange={(e) => setEntryReason(e.target.value)}
                    placeholder="Reason for rejecting (required)"
                    className="w-full h-8 rounded border border-[var(--ara-hairline)] bg-background px-3 text-xs text-foreground"
                  />
                )}

                {entryState === "evidence" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={entryDelivery}
                      onChange={(e) => setEntryDelivery(e.target.value as EvidenceDelivery)}
                      className="h-8 rounded border border-[var(--ara-hairline)] bg-background px-2 text-xs text-foreground font-mono-meta"
                    >
                      <option value="excerpt_included">excerpt_included</option>
                      <option value="file_attached">file_attached</option>
                      <option value="reference_only">reference_only</option>
                    </select>
                    <input
                      type="text"
                      value={entryQuote}
                      onChange={(e) => setEntryQuote(e.target.value)}
                      placeholder="Optional verbatim excerpt"
                      className="sm:col-span-2 h-8 rounded border border-[var(--ara-hairline)] bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={entryKey}
                    onChange={(e) => setEntryKey(e.target.value)}
                    placeholder="Decision key (optional)"
                    className="h-8 rounded border border-[var(--ara-hairline)] bg-background px-2.5 text-xs text-foreground font-mono-meta"
                  />
                  <input
                    type="text"
                    value={entrySupersedes}
                    onChange={(e) => setEntrySupersedes(e.target.value)}
                    placeholder="Supersedes ID (e.g. D01)"
                    className="h-8 rounded border border-[var(--ara-hairline)] bg-background px-2.5 text-xs text-foreground font-mono-meta"
                  />
                  <select
                    value={entryMomentId}
                    onChange={(e) => setEntryMomentId(e.target.value)}
                    className="h-8 rounded border border-[var(--ara-hairline)] bg-background px-2 text-xs text-foreground"
                  >
                    <option value="">Link Moment (optional)</option>
                    {artworks.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busy || !entryText.trim()}
                    className="text-xs h-8"
                  >
                    <Plus size={13} className="mr-1" />
                    Add to Ledger
                  </Button>
                </div>
              </form>

              {/* Ledger sections */}
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono-meta uppercase tracking-wider text-muted-foreground">
                    Ledger · {entries.filter((e) => !e.withdrawn).length} active
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showWithdrawn}
                      onChange={(e) => setShowWithdrawn(e.target.checked)}
                      className="accent-foreground"
                    />
                    Show withdrawn
                  </label>
                </div>

                {STATE_ORDER.map((st) => {
                  const list = groupedEntries[st];
                  if (list.length === 0) return null;
                  return (
                    <section key={st} className="space-y-2">
                      <h2 className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--ara-ink-muted)] pb-1 border-b border-[var(--ara-hairline)]">
                        {STATE_LABELS[st]} ({list.length})
                      </h2>
                      <div className="space-y-2">
                        {list.map((entry) => (
                          <div
                            key={entry.id}
                            className={cn(
                              "rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-3.5 space-y-2",
                              entry.withdrawn && "opacity-50",
                            )}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono-meta text-foreground font-medium">
                                {entry.id}
                              </span>
                              {entry.required && (
                                <span className="text-[10px] font-mono-meta px-1.5 py-0.5 rounded border border-[var(--ara-hairline-hi)] text-foreground">
                                  REQUIRED
                                </span>
                              )}
                              {entry.decisionKey && (
                                <span className="text-[10px] font-mono-meta text-muted-foreground">
                                  key:{entry.decisionKey}
                                </span>
                              )}
                              {entry.supersedes && (
                                <span className="text-[10px] font-mono-meta text-muted-foreground">
                                  supersedes {entry.supersedes}
                                </span>
                              )}
                              {entry.delivery && (
                                <span className="text-[10px] font-mono-meta text-muted-foreground">
                                  {DELIVERY_LABELS[entry.delivery]}
                                </span>
                              )}
                              {entry.withdrawn && (
                                <span className="text-[10px] font-mono-meta text-[var(--ara-recording)]">
                                  withdrawn
                                </span>
                              )}
                              <div className="ml-auto">
                                {entry.withdrawn ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleReinstate(entry.id)}
                                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                                  >
                                    <RotateCcw size={11} />
                                    Reinstate
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleWithdraw(entry.id)}
                                    className="text-[11px] text-muted-foreground hover:text-[var(--ara-recording)] transition-colors"
                                  >
                                    Withdraw
                                  </button>
                                )}
                              </div>
                            </div>

                            <p
                              className={cn(
                                "text-sm text-foreground leading-relaxed",
                                entry.withdrawn && "line-through",
                              )}
                            >
                              {entry.text}
                            </p>

                            {entry.reason && (
                              <p className="text-xs text-muted-foreground">
                                Reason: {entry.reason}
                              </p>
                            )}

                            {entry.evidenceQuote && (
                              <p className="text-xs text-muted-foreground italic border-l border-[var(--ara-hairline-hi)] pl-2.5">
                                “{entry.evidenceQuote}”
                              </p>
                            )}

                            {entry.momentIds && entry.momentIds.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {entry.momentIds.map((mid) => {
                                  const m = artworkById.get(mid);
                                  const refMeta = entry.evidenceRefs?.find(
                                    (r) => r.momentId === mid,
                                  );
                                  return (
                                    <Link
                                      key={mid}
                                      to={m ? `/work/${m.id}` : "#"}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[var(--ara-hairline)] text-[11px] text-muted-foreground hover:text-foreground hover:border-[var(--ara-hairline-hi)] transition-colors"
                                    >
                                      <Link2 size={10} />
                                      <span>{m ? m.title : mid}</span>
                                      <span className="font-mono-meta text-[10px] opacity-70">
                                        {refMeta?.delivery ?? "reference_only"}
                                      </span>
                                      {m && <ExternalLink size={9} />}
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>

            {/* Right: Compiled bundle preview */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
              <div className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded border border-[var(--ara-hairline)] p-0.5 bg-background">
                    {(["quick", "working", "handoff"] as BundleMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setBundleMode(m)}
                        className={cn(
                          "px-2.5 py-1 rounded text-[11px] font-mono-meta capitalize transition-colors",
                          bundleMode === m
                            ? "bg-foreground text-background"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {compiled && (
                    <span
                      className={cn(
                        "text-[11px] font-mono-meta",
                        compiled.overBudget
                          ? "text-[var(--ara-recording)]"
                          : "text-muted-foreground",
                      )}
                    >
                      {compiled.tokens}/{compiled.maxTokens} tok
                    </span>
                  )}
                </div>

                {compiled && (
                  <pre className="text-[11px] font-mono-meta leading-relaxed whitespace-pre-wrap break-words bg-background border border-[var(--ara-hairline)] rounded p-3.5 max-h-[58vh] overflow-y-auto text-foreground/90">
                    {compiled.markdown}
                  </pre>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    disabled={!compiled}
                    onClick={() =>
                      compiled && void copyText("Bundle", compiled.markdown)
                    }
                    className="text-xs h-8 flex-1"
                  >
                    {copiedKey === "Bundle" ? (
                      <Check size={13} className="mr-1.5" />
                    ) : (
                      <Copy size={13} className="mr-1.5" />
                    )}
                    Copy Bundle
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!compiled}
                    onClick={() =>
                      compiled &&
                      downloadFile(`${activeContext.slug}-${bundleMode}.md`, compiled.markdown)
                    }
                    className="text-xs h-8 border-[var(--ara-hairline)]"
                  >
                    <Download size={13} className="mr-1.5" />
                    .md
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void copyText(
                        "Update Prompt",
                        generateUpdatePrompt(activeContext, entries),
                      )
                    }
                    className="text-xs h-8 border-[var(--ara-hairline)]"
                    title="Fallback prompt for non-MCP AI apps"
                  >
                    {copiedKey === "Update Prompt" ? (
                      <Check size={13} className="mr-1.5" />
                    ) : (
                      <Copy size={13} className="mr-1.5" />
                    )}
                    Prompt
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <PendingReviewSheet
        open={pendingOpen}
        onOpenChange={setPendingOpen}
        context={activeContext}
        entries={entries}
        pending={pending}
        busy={busy}
        onApprove={handleApprovePending}
        onReject={handleRejectPending}
      />
    </Layout>
  );
}
