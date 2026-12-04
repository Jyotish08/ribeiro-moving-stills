import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, Split, Columns2 } from "lucide-react";
import { type Artwork, getCoverImage } from "@/data/artworks";
import { getParent, getChildren, getSiblings, getLineageChain } from "@/data/lineage";
import { useResolvedMediaUrl } from "@/lib/media";
import { Button } from "@/components/ui/button";
import { MediumBadge } from "./MediumBadge";
import { CrossroadsModal } from "./CrossroadsModal";

function BranchCoverImg({ branch }: { branch: Artwork }) {
  const src = useResolvedMediaUrl(getCoverImage(branch));
  return <img src={src} alt={branch.mediaPreview.alt} className="w-full aspect-[16/9] object-cover" />;
}

export function LineageStrip({ artwork, all, onBranch }: { artwork: Artwork; all: Artwork[]; onBranch: () => void }) {
  const [compareOpen, setCompareOpen] = useState(false);
  const parent = getParent(artwork, all);
  const branches = getChildren(artwork, all);
  const siblings = getSiblings(artwork, all);
  const ancestors = getLineageChain(artwork, all).slice(0, -1);
  const comparisonParent = branches.length >= 2 ? artwork : parent;
  const directions = branches.length >= 2 ? branches : parent && siblings.length ? getChildren(parent, all) : [];

  return (
    <section className="container-wide pb-16 md:pb-24" aria-labelledby="lineage-title">
      <div className="border-t border-separator pt-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="lineage-title" className="font-display text-2xl">Roots & branches</h2>
          <div className="flex flex-wrap gap-3">
            {comparisonParent && directions.length >= 2 && <Button variant="ghost" className="rounded-none text-xs uppercase tracking-widest whitespace-normal" onClick={() => setCompareOpen(true)}><Columns2 aria-hidden />Compare directions</Button>}
            <Button variant="outline" className="rounded-none text-xs uppercase tracking-widest whitespace-normal" onClick={onBranch}><Split aria-hidden />{artwork.status === "spark" ? "Branch into a piece" : "Branch a new direction"}</Button>
          </div>
        </div>
        {ancestors.length > 0 && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {ancestors.map((a, index) => <Link key={a.id} to={`/work/${a.id}`} className="text-sm text-muted-foreground hover-highlight break-words"><span className="text-label mr-2">{index === 0 ? "Root" : "Parent"}</span>{a.title}</Link>)}
          <ArrowDown size={16} className="text-muted-foreground" aria-hidden />
        </div>}
        <div className="border-l-2 border-accent pl-5 space-y-2">
          <p className="text-label">{artwork.status === "spark" ? "Current Spark" : "Current piece"}</p>
          <p className="font-display text-xl break-words">{artwork.title}</p>
          {artwork.branchNote && <p className="text-sm text-muted-foreground break-words">{artwork.branchNote}</p>}
        </div>
        {branches.length > 0 && <div className="space-y-3">
          <p className="text-label">Branches · {branches.length}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {branches.map((branch) => <Link key={branch.id} to={`/work/${branch.id}`} className="group border border-separator p-4 space-y-3 hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0">
              <BranchCoverImg branch={branch} />
              <h3 className="font-display text-lg break-words group-hover:text-accent">{branch.title}</h3>
              <div className="flex flex-wrap items-center gap-2 text-muted-foreground"><MediumBadge medium={branch.medium} />{branch.eraLabel && <span className="text-label break-words">{branch.eraLabel}</span>}{branch.status === "spark" && <span className="text-label">Spark</span>}</div>
              {branch.branchNote && <p className="text-sm text-muted-foreground break-words">{branch.branchNote}</p>}
            </Link>)}
          </div>
        </div>}
      </div>
      {comparisonParent && directions.length >= 2 && <CrossroadsModal key={comparisonParent.id} open={compareOpen} onOpenChange={setCompareOpen} parent={comparisonParent} directions={directions} />}
    </section>
  );
}