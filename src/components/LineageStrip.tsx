import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, Split, Columns2 } from "lucide-react";
import { type Artwork, getCoverImage } from "@/data/artworks";
import { getParent, getChildren, getSiblings, getLineageChain } from "@/data/lineage";
import { useResolvedMediaUrl } from "@/lib/media";
import { MediumBadge } from "./MediumBadge";
import { CrossroadsModal } from "./CrossroadsModal";
import { TypographicCard } from "./TypographicCard";

function BranchCoverImg({ branch }: { branch: Artwork }) {
  const src = useResolvedMediaUrl(getCoverImage(branch));
  const isTypographic =
    branch.hasVisualCover === false ||
    (branch.mediaPreview.kind === "image" && branch.mediaPreview.src === "/placeholder.svg");
  if (isTypographic) {
    return (
      <div className="aspect-[4/3] overflow-hidden rounded">
        <TypographicCard artwork={branch} className="border-0 p-3" />
      </div>
    );
  }
  return <img src={src} alt={branch.mediaPreview.alt} className="w-full aspect-[4/3] object-cover rounded" />;
}

export function LineageStrip({ artwork, all, onBranch }: { artwork: Artwork; all: Artwork[]; onBranch: () => void }) {
  const [compareOpen, setCompareOpen] = useState(false);
  const parent = getParent(artwork, all);
  const branches = getChildren(artwork, all);
  const siblings = getSiblings(artwork, all);
  const ancestors = getLineageChain(artwork, all).slice(0, -1);
  const comparisonParent = branches.length >= 2 ? artwork : parent;
  const directions = branches.length >= 2 ? branches : parent && siblings.length ? getChildren(parent, all) : [];

  if (ancestors.length === 0 && branches.length === 0) return null;

  return (
    <div className="pt-6 border-t border-[var(--ara-hairline)] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-muted-foreground">Threads</h3>
        <div className="flex flex-wrap gap-2">
          {comparisonParent && directions.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <Columns2 size={12} aria-hidden />
              <span>Compare directions</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBranch}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <Split size={12} aria-hidden />
            <span>{artwork.status === "spark" ? "Grow into a piece" : "Branch"}</span>
          </button>
        </div>
      </div>

      {ancestors.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
          {ancestors.map((a, index) => (
            <Link key={a.id} to={`/work/${a.id}`} className="text-muted-foreground hover:text-foreground transition-colors">
              <span className="font-mono-meta text-[11px] opacity-65 mr-1.5">
                {index === 0 ? "Root" : "From"}
              </span>
              {a.title}
            </Link>
          ))}
          <ArrowDown size={13} className="text-muted-foreground/60" aria-hidden />
        </div>
      )}

      {artwork.branchNote && (
        <p className="text-sm text-muted-foreground border-l border-[var(--ara-hairline-hi)] pl-3">
          {artwork.branchNote}
        </p>
      )}

      {branches.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Branched directions · {branches.length}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {branches.map((branch) => (
              <Link
                key={branch.id}
                to={`/work/${branch.id}`}
                className="group rounded-md border border-[var(--ara-hairline)] bg-card p-3.5 space-y-2.5 hover:border-[var(--ara-hairline-hi)] transition-colors min-w-0"
              >
                <BranchCoverImg branch={branch} />
                <h4 className="text-sm font-medium text-foreground truncate">{branch.title}</h4>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <MediumBadge medium={branch.medium} />
                  {branch.eraLabel && <span className="truncate">{branch.eraLabel}</span>}
                </div>
                {branch.branchNote && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{branch.branchNote}</p>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}

      {comparisonParent && directions.length >= 2 && (
        <CrossroadsModal
          key={comparisonParent.id}
          open={compareOpen}
          onOpenChange={setCompareOpen}
          parent={comparisonParent}
          directions={directions}
        />
      )}
    </div>
  );
}
