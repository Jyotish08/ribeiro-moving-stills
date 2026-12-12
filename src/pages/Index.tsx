import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LayoutGrid, List, Plus } from "lucide-react";
import { Layout } from "@/components/Layout";
import { TypographicCard } from "@/components/TypographicCard";
import { StudioPortraitCard } from "@/components/StudioPortraitCard";
import { RevisitStrip } from "@/components/RevisitStrip";
import { FloatingCaptureDock } from "@/components/FloatingCaptureDock";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { formatArtworkDate, getCoverImage, type Artwork } from "@/data/artworks";
import { useArtworks, useStoreReady } from "@/data/artworkStore";
import { useResolvedMediaUrl } from "@/lib/media";
import { resolveArtifactDomain, type ArtifactDomain } from "@/types/artifact";
import { cn } from "@/lib/utils";

const STUDIO_NAME_KEY = "ara:studio-name";

type GridFilter = "ALL" | ArtifactDomain;
type ViewMode = "grid" | "index";

const GRID_FILTERS: { id: GridFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "CODE_BUILD", label: "Code" },
  { id: "STUDY_PROOF", label: "Study" },
  { id: "WRITING", label: "Writing" },
  { id: "AUDIO_MUSIC", label: "Audio" },
  { id: "VISUAL", label: "Visual" },
  { id: "SPARK", label: "Sparks" },
];

function isTypographicArtwork(artwork: Artwork): boolean {
  if (artwork.hasVisualCover === false) return true;
  if (artwork.mediaPreview.kind === "image" && artwork.mediaPreview.src === "/placeholder.svg") {
    return true;
  }
  return false;
}

function WallCardImage({ artwork }: { artwork: Artwork }) {
  const src = useResolvedMediaUrl(getCoverImage(artwork));
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return <TypographicCard artwork={artwork} />;
  }

  return (
    <div className="relative w-full h-full bg-[#131311] overflow-hidden">
      <img
        src={src}
        alt={artwork.mediaPreview.alt}
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.015]"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pt-10 flex items-end justify-between gap-3"
        style={{ background: "linear-gradient(to top, rgba(10,10,9,0.82), rgba(10,10,9,0))" }}
      >
        <span className="text-sm font-medium tracking-[-0.01em] text-[#ECEAE4] truncate">
          {artwork.title}
        </span>
        {artwork.eraLabel && (
          <span className="font-mono-meta text-[11px] text-[#A3A098] shrink-0">
            {artwork.eraLabel}
          </span>
        )}
      </div>
    </div>
  );
}

const Index = () => {
  const artworks = useArtworks();
  const ready = useStoreReady();
  const [filter, setFilter] = useState<GridFilter>("ALL");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [newOpen, setNewOpen] = useState(false);

  // Click-to-edit locally persisted studio name
  const [studioName, setStudioName] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_NAME_KEY) || "ARA Studio";
    } catch {
      return "ARA Studio";
    }
  });
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(studioName);

  // Index mode hover preview state (anchored to right viewport side via GPU translate3d)
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [previewY, setPreviewY] = useState(180);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  const saveStudioName = () => {
    const clean = draftName.trim() || "ARA Studio";
    setStudioName(clean);
    setDraftName(clean);
    setEditingName(false);
    try {
      localStorage.setItem(STUDIO_NAME_KEY, clean);
    } catch {
      /* ignore */
    }
  };

  const filteredNodes = useMemo(() => {
    if (filter === "ALL") return artworks;
    return artworks.filter((a) => {
      const domain = resolveArtifactDomain(
        a.domain ?? (a.status === "spark" ? "SPARK" : a.medium),
      );
      return domain === filter;
    });
  }, [artworks, filter]);

  const hoveredItem = useMemo(
    () => (viewMode === "index" && hoveredId ? filteredNodes.find((a) => a.id === hoveredId) ?? null : null),
    [viewMode, hoveredId, filteredNodes],
  );

  // Empty-archive manifesto hero gated strictly to ready && artworks.length === 0
  if (ready && artworks.length === 0) {
    return (
      <Layout>
        <section className="container-wide min-h-[78vh] flex flex-col justify-center py-20">
          <div className="max-w-2xl space-y-6">
            <h1 className="text-display text-foreground">Every devotion is art.</h1>
            <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
              Keep your images, notes, sound, and code together with a voice memo from the moment they began.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                className="inline-flex items-center gap-2 rounded-md bg-foreground text-background px-5 py-2.5 text-sm font-medium hover:bg-foreground/90 transition-colors duration-150"
              >
                <Plus size={15} aria-hidden />
                <span>Add your first piece</span>
              </button>
            </div>
          </div>
        </section>

        <FloatingCaptureDock onOpenAddPiece={() => setNewOpen(true)} composerOpen={newOpen} />
        <NewEntrySheet open={newOpen} onOpenChange={setNewOpen} />
      </Layout>
    );
  }

  return (
    <Layout>
      {/* Studio Identity Header (single location for the signature portrait card) */}
      <section className="container-wide pt-10 pb-8 border-b border-[var(--ara-hairline)]">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <StudioPortraitCard studioName={studioName} />

          <div className="min-w-0 space-y-1.5">
            {editingName ? (
              <input
                ref={nameInputRef}
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={saveStudioName}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveStudioName();
                  if (e.key === "Escape") {
                    setDraftName(studioName);
                    setEditingName(false);
                  }
                }}
                aria-label="Studio name"
                className="bg-transparent border-b border-foreground/40 text-2xl md:text-3xl font-semibold tracking-[-0.03em] text-foreground focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftName(studioName);
                  setEditingName(true);
                }}
                title="Click to rename studio"
                className="text-left text-2xl md:text-3xl font-semibold tracking-[-0.03em] text-foreground hover:opacity-80 transition-opacity duration-150"
              >
                {studioName}
              </button>
            )}
            <p className="text-sm text-muted-foreground max-w-xl">
              Notes, studies, sound, and the voice behind why each piece started.
            </p>
          </div>
        </div>
      </section>

      {/* Collapsible 1-row revisit strip */}
      <RevisitStrip artworks={artworks} />

      {/* Wall Controls & Collection */}
      <section className="container-wide pt-8 pb-28" aria-label="Wall">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-7">
          <div className="flex overflow-x-auto no-scrollbar gap-1.5 pb-1" role="tablist" aria-label="Filter pieces">
            {GRID_FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "shrink-0 rounded-md px-3 py-1.5 text-xs transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
                    active
                      ? "bg-foreground text-background font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-card",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Minimal 2-icon [ Grid | Index ] toggle */}
          <div
            className="inline-flex items-center self-start sm:self-auto rounded-md bg-card border border-[var(--ara-hairline)] p-0.5"
            role="group"
            aria-label="View layout"
          >
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-pressed={viewMode === "grid"}
              aria-label="Grid view"
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors duration-150",
                viewMode === "grid"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LayoutGrid size={13} aria-hidden />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("index")}
              aria-pressed={viewMode === "index"}
              aria-label="Index view"
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors duration-150",
                viewMode === "index"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <List size={13} aria-hidden />
              <span>Index</span>
            </button>
          </div>
        </div>

        {filteredNodes.length === 0 ? (
          <p className="py-16 text-sm text-muted-foreground">
            No pieces match this filter yet.
          </p>
        ) : viewMode === "grid" ? (
          /* Uniform 4:3 Wall Grid — zero masonry spans, zero hover popups */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredNodes.map((artwork) => (
              <Link
                key={artwork.id}
                to={`/work/${artwork.id}`}
                className="group block aspect-[4/3] w-full overflow-hidden rounded-md border border-[var(--ara-hairline)] bg-card transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--ara-hairline-hi)]"
              >
                {isTypographicArtwork(artwork) ? (
                  <TypographicCard artwork={artwork} className="border-0" />
                ) : (
                  <WallCardImage artwork={artwork} />
                )}
              </Link>
            ))}
          </div>
        ) : (
          /* Editorial Index View — 52px rows + right-anchored floating 4:3 preview */
          <div
            className="relative border-t border-[var(--ara-hairline)]"
            onMouseLeave={() => setHoveredId(null)}
          >
            {filteredNodes.map((artwork) => {
              const metaParts = [artwork.eraLabel, formatArtworkDate(artwork.dateCreated)].filter(Boolean);
              const active = hoveredId === artwork.id;
              return (
                <Link
                  key={artwork.id}
                  to={`/work/${artwork.id}`}
                  onMouseEnter={(e) => {
                    setHoveredId(artwork.id);
                    const rect = e.currentTarget.getBoundingClientRect();
                    const clampedY = Math.max(88, Math.min(window.innerHeight - 280, rect.top - 40));
                    setPreviewY(clampedY);
                  }}
                  onFocus={() => setHoveredId(artwork.id)}
                  onBlur={() => setHoveredId((prev) => (prev === artwork.id ? null : prev))}
                  className={cn(
                    "h-[52px] flex items-center justify-between gap-4 border-b border-[var(--ara-hairline)] px-2 transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
                    active ? "bg-card/70 text-foreground" : "text-foreground/85 hover:text-foreground",
                  )}
                >
                  <span className="text-sm font-medium tracking-[-0.01em] truncate">
                    {artwork.title}
                  </span>
                  <span className="font-mono-meta text-xs text-muted-foreground shrink-0">
                    {metaParts.join(" · ")}
                  </span>
                </Link>
              );
            })}

            {/* Right-anchored floating 4:3 preview card via GPU translate3d */}
            <div
              aria-hidden="true"
              className={cn(
                "hidden lg:block pointer-events-none fixed right-12 top-0 z-30 w-[300px] aspect-[4/3] rounded-md overflow-hidden border border-[var(--ara-hairline)] bg-card shadow-2xl transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                hoveredItem ? "opacity-100" : "opacity-0",
              )}
              style={{
                transform: `translate3d(0, ${hoveredItem ? previewY : previewY + 4}px, 0)`,
                transition:
                  "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {hoveredItem &&
                (isTypographicArtwork(hoveredItem) ? (
                  <TypographicCard artwork={hoveredItem} className="border-0" />
                ) : (
                  <WallCardImage artwork={hoveredItem} />
                ))}
            </div>
          </div>
        )}
      </section>

      <FloatingCaptureDock onOpenAddPiece={() => setNewOpen(true)} composerOpen={newOpen} />
      <NewEntrySheet open={newOpen} onOpenChange={setNewOpen} />
    </Layout>
  );
};

export default Index;
