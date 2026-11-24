import { useMemo, useRef, useState } from "react";
import { Plus, Play, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { ProjectListItem } from "@/components/ProjectListItem";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { MemoQueuePlayer } from "@/components/MemoQueuePlayer";
import { Button } from "@/components/ui/button";
import { filterByStatus } from "@/data/lineage";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  exportArchive,
  importArchive,
  resetDemoData,
  todayISODate,
  useArtworks,
  useHasLocalChanges,
} from "@/data/artworkStore";
import {
  FILTER_DIMENSION_LABELS,
  filterArtworks,
  filterOptions,
  playableQueue,
  type ArtworkFilter,
  type FilterDimension,
} from "@/data/filters";
import type { Artwork } from "@/data/artworks";
import { cn } from "@/lib/utils";

const DIMENSIONS: FilterDimension[] = ["medium", "era", "emotion"];

const pill = (active: boolean) =>
  cn(
    "text-[10px] md:text-xs uppercase tracking-widest px-3 py-1.5 border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active ? "bg-accent text-accent-foreground border-accent" : "border-separator text-muted-foreground hover:text-foreground hover:border-foreground/40",
  );

const utilCls =
  "inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground hover-highlight disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const Work = () => {
  const artworksByDate = useArtworks();
  const hasLocalChanges = useHasLocalChanges();
  const [newOpen, setNewOpen] = useState(false);
  const [shelf, setShelf] = useState<"piece" | "spark">("piece");
  const [dimension, setDimension] = useState<FilterDimension>("medium");
  const [filter, setFilter] = useState<ArtworkFilter | null>(null);
  const [queue, setQueue] = useState<Artwork[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const shelfArtworks = useMemo(() => filterByStatus(artworksByDate, shelf), [artworksByDate, shelf]);
  const options = useMemo(() => filterOptions(shelfArtworks, dimension), [shelfArtworks, dimension]);
  // A filter whose value vanished (e.g. after a reset) falls back to showing everything.
  const activeFilter =
    filter && filterOptions(shelfArtworks, filter.dimension).some((o) => o.value === filter.value) ? filter : null;
  const visible = filterArtworks(shelfArtworks, activeFilter);
  const playable = playableQueue(visible);

  const handleExport = async () => {
    setBusy(true);
    try {
      const text = await exportArchive();
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `voice-time-capsule-${todayISODate()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Archive exported", { description: "Keep the file somewhere safe. Import it on any device to restore." });
    } catch (e) {
      toast.error("Export failed", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const added = await importArchive(await file.text());
      const parts = [
        added.entries && `${added.entries} piece${added.entries === 1 ? "" : "s"}`,
        added.memos && `${added.memos} memo${added.memos === 1 ? "" : "s"}`,
        added.revisits && `${added.revisits} revisit note${added.revisits === 1 ? "" : "s"}`,
      ].filter(Boolean);
      toast.success(parts.length ? "Archive imported" : "Nothing new to import", {
        description: parts.length ? `Added ${parts.join(", ")}.` : "Everything in this archive is already here.",
      });
    } catch (e) {
      toast.error("Import failed", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout showEchelonFooter>
      {/* Header */}
      <section className="container-wide pt-16 md:pt-24 pb-12 md:pb-16">
        <h1 className="font-display text-6xl md:text-8xl lg:text-9xl font-bold tracking-tight">
          Projects
        </h1>
        <div className="mt-6 flex flex-col md:flex-row md:items-end md:justify-between gap-8">
          <p className="max-w-md text-muted-foreground">
            AI images, AI video, paint and pixels, web and UI — each piece comes with a voice memo recorded the moment it was made.
          </p>
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="self-start md:self-auto inline-flex items-center gap-2 bg-accent text-accent-foreground px-5 py-3 text-xs uppercase tracking-widest transition-transform duration-300 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Plus size={14} aria-hidden /> New entry
          </button>
        </div>

        {/* Utility bar: backup + reset */}
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" onClick={handleExport} disabled={busy || !hasLocalChanges} className={utilCls} title={hasLocalChanges ? undefined : "Add a piece or memo first"}>
            <Download size={13} aria-hidden /> Export archive
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className={utilCls}>
            <Upload size={13} aria-hidden /> Import archive
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              handleImport(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {hasLocalChanges && (
            <AlertDialog>
              <AlertDialogTrigger className={utilCls}>Reset demo data</AlertDialogTrigger>
              <AlertDialogContent className="border-separator">
                <AlertDialogHeader>
                  <AlertDialogTitle className="font-display">Reset demo data?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes every piece, voice memo and revisit note you added in this browser and brings back the original five samples. Export an archive first if you want to keep them.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="rounded-none">Keep my entries</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => resetDemoData().catch((e) => toast.error("Reset failed", { description: (e as Error).message }))}
                    className="rounded-none bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Reset
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </section>

      {/* Filters + continuous playback */}
      <section className="container-wide pb-8 space-y-4" aria-label="Filter pieces">
        <div className="flex gap-6 border-b border-separator pb-4" role="tablist" aria-label="Portfolio shelf">
          {(["piece", "spark"] as const).map((value) => <Button key={value} variant="ghost" role="tab" aria-selected={shelf === value} onClick={() => { setShelf(value); setFilter(null); setQueue(null); }} className={cn("rounded-none border-b-2 text-sm uppercase tracking-widest", shelf === value ? "border-accent text-foreground" : "border-transparent text-muted-foreground")}>{value === "piece" ? "Works" : "Sparks"}<span className="text-muted-foreground tabular-nums">{filterByStatus(artworksByDate, value).length}</span></Button>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-5" role="tablist" aria-label="Filter by">
            {DIMENSIONS.map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={dimension === d}
                onClick={() => setDimension(d)}
                className={cn(
                  "text-xs uppercase tracking-widest pb-1 border-b transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  dimension === d ? "text-foreground border-accent" : "text-muted-foreground border-transparent hover:text-foreground",
                )}
              >
                {FILTER_DIMENSION_LABELS[d]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setQueue(playable)}
            disabled={playable.length === 0}
            className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-foreground hover-highlight disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play size={13} fill="currentColor" aria-hidden /> Play memos in view
            <span className="text-muted-foreground tabular-nums">({playable.length})</span>
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={!activeFilter} onClick={() => setFilter(null)} className={pill(!activeFilter)}>
            All
          </button>
          {options.map((o) => {
            const active = activeFilter?.dimension === dimension && activeFilter.value === o.value;
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(active ? null : { dimension, value: o.value })}
                className={pill(active)}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        {activeFilter && activeFilter.dimension !== dimension && (
          <p className="text-xs text-muted-foreground">
            Showing {FILTER_DIMENSION_LABELS[activeFilter.dimension].toLowerCase()}:{" "}
            <span className="text-foreground">
              {filterOptions(shelfArtworks, activeFilter.dimension).find((o) => o.value === activeFilter.value)?.label}
            </span>
          </p>
        )}
      </section>

      {/* Artwork List */}
      <section className="pb-24 border-t border-separator">
        {visible.map((artwork) => (
          <ProjectListItem key={artwork.id} artwork={artwork} />
        ))}
        {visible.length === 0 && (
          <p className="container-wide py-16 text-muted-foreground">{shelf === "spark" && !activeFilter ? "No dormant Sparks yet." : "Nothing matches this filter yet."}</p>
        )}
      </section>
      {queue && <div className="h-16" aria-hidden />}

      <NewEntrySheet key={shelf} open={newOpen} onOpenChange={setNewOpen} initialStatus={shelf} />
      {queue && <MemoQueuePlayer key={queue.map((a) => a.id).join("|")} queue={queue} onClose={() => setQueue(null)} />}
    </Layout>
  );
};

export default Work;
