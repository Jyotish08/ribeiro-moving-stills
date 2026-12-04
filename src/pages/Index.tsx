import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, ArrowRight, Mic } from "lucide-react";
import { Layout } from "@/components/Layout";
import { ArtifactSpecimenCard } from "@/components/ArtifactSpecimenCard";
import { ArchivalAudioPlayer } from "@/components/ArchivalAudioPlayer";
import { AwaitingReflectionIndex } from "@/components/AwaitingReflectionIndex";
import { NewEntrySheet } from "@/components/NewEntrySheet";
import { formatArtworkDate, getCoverImage, type Artwork } from "@/data/artworks";
import { useArtworks } from "@/data/artworkStore";
import { useResolvedMediaUrl } from "@/lib/media";
import { resolveArtifactDomain, type ArtifactDomain } from "@/types/artifact";
import { cn } from "@/lib/utils";

function ArchiveNodeImage({ artwork }: { artwork: Artwork }) {
  const src = useResolvedMediaUrl(getCoverImage(artwork));
  return <img src={src} alt={artwork.mediaPreview.alt} className="w-full h-full object-cover" />;
}

type GridFilter = "ALL" | ArtifactDomain;

const GRID_FILTERS: { id: GridFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "CODE_BUILD", label: "Code / Build" },
  { id: "STUDY_PROOF", label: "Study / Proof" },
  { id: "WRITING", label: "Writing" },
  { id: "AUDIO_MUSIC", label: "Audio" },
  { id: "VISUAL", label: "Visual" },
  { id: "SPARK", label: "Sparks" },
];

const HERO_LINES = ["EVERY", "DEVOTION", "IS ART."];

const Index = () => {
  const artworks = useArtworks();
  const [filter, setFilter] = useState<GridFilter>("ALL");
  const [newOpen, setNewOpen] = useState(false);
  const [heroRevealed, setHeroRevealed] = useState(false);
  const heroSectionRef = useRef<HTMLElement>(null);
  const heroLineRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const heroSubcopyRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setHeroRevealed(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let currentY = window.scrollY;
    let targetY = window.scrollY;
    let velocity = 0;

    const tick = () => {
      targetY = window.scrollY;
      const prevY = currentY;
      currentY += (targetY - currentY) * 0.14;
      velocity = (currentY - prevY) * 0.35;

      const heroEl = heroSectionRef.current;
      const heroHeight = heroEl ? Math.max(heroEl.offsetHeight, 1) : 420;
      const progress = Math.min(1.5, Math.max(0, currentY / heroHeight));
      const clampedSkew = Math.max(-3.5, Math.min(3.5, -velocity * 0.18));

      heroLineRefs.current.forEach((el, idx) => {
        if (!el) return;
        const direction = idx % 2 === 0 ? 1 : -1;
        const driftX = direction * progress * (10 + idx * 4);
        el.style.transform = `translate3d(${driftX}px, 0, 0) skewX(${clampedSkew}deg)`;
      });

      if (heroSubcopyRef.current) {
        heroSubcopyRef.current.style.transform = `translate3d(0, ${progress * -8}px, 0)`;
      }

      if (Math.abs(targetY - currentY) > 0.1 || Math.abs(velocity) > 0.05) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Zone A: Live "Then vs. Now" Mirror Spotlight
  const spotlight = useMemo(() => {
    return (
      artworks.find((a) => a.audioUrl && a.revisitMemos && a.revisitMemos.length > 0) ??
      artworks.find((a) => a.revisitMemos && a.revisitMemos.length > 0) ??
      artworks[0]
    );
  }, [artworks]);

  // Zone B: Unvisited Moments Queue (0 revisit reflections)
  const unvisited = useMemo(() => {
    return artworks.filter((a) => !a.revisitMemos || a.revisitMemos.length === 0).slice(0, 6);
  }, [artworks]);

  // Zone C: Recent Archive Nodes Grid
  const filteredNodes = useMemo(() => {
    if (filter === "ALL") return artworks;
    return artworks.filter((a) => {
      const domain = resolveArtifactDomain(
        (a as Artwork & { domain?: string }).domain ?? (a.status === "spark" ? "SPARK" : a.medium),
      );
      return domain === filter;
    });
  }, [artworks, filter]);

  const latestRevisit = spotlight?.revisitMemos?.[spotlight.revisitMemos.length - 1];

  return (
    <Layout showEchelonFooter>
      {/* Compact ARA Thesis Header */}
      <section ref={heroSectionRef} className="container-wide pt-10 pb-10 border-b border-separator overflow-hidden">
        <div className="max-w-4xl space-y-4">
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            ARA // Personal Archive & Creative Mirror
          </p>
          <h1 className="font-display text-4xl sm:text-6xl md:text-7xl font-bold tracking-tight text-foreground leading-[0.95]">
            {HERO_LINES.map((line, idx) => (
              <span key={line} className="block overflow-hidden">
                <span
                  ref={(el) => {
                    heroLineRefs.current[idx] = el;
                  }}
                  className="inline-block will-change-transform"
                  style={{
                    transition: "transform 900ms cubic-bezier(0.16, 1, 0.3, 1), opacity 900ms cubic-bezier(0.16, 1, 0.3, 1)",
                    transitionDelay: `${idx * 90}ms`,
                    transform: heroRevealed ? "translate3d(0, 0, 0)" : "translate3d(0, 105%, 0)",
                    opacity: heroRevealed ? 1 : 0,
                  }}
                >
                  {line}
                </span>
              </span>
            ))}
          </h1>
          <div className="overflow-hidden">
            <p
              ref={heroSubcopyRef}
              className="text-sm md:text-base text-muted-foreground max-w-2xl leading-relaxed will-change-transform"
              style={{
                transition: "transform 950ms cubic-bezier(0.16, 1, 0.3, 1), opacity 950ms cubic-bezier(0.16, 1, 0.3, 1)",
                transitionDelay: "280ms",
                transform: heroRevealed ? "translate3d(0, 0, 0)" : "translate3d(0, 100%, 0)",
                opacity: heroRevealed ? 1 : 0,
              }}
            >
              ARA is a private, local-first personal archive and creative mirror for your code breakthroughs, proofs, essays, music, and visual work—preserving your locked original voice conviction and how your thinking evolves over time.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="group relative overflow-hidden inline-flex items-center gap-2 rounded-none border border-black dark:border-white px-5 py-2.5 text-xs uppercase tracking-widest text-black dark:text-white transition-colors duration-300 hover:text-white dark:hover:text-black focus-visible:text-white dark:focus-visible:text-black"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 origin-left scale-x-0 bg-black dark:bg-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-focus-visible:scale-x-100"
              />
              <span className="relative z-10 inline-flex items-center gap-2">
                <Plus size={14} aria-hidden /> Archive an Artifact
              </span>
            </button>
            <Link
              to="/work"
              className="group relative overflow-hidden inline-flex items-center gap-2 rounded-none border border-black dark:border-white px-5 py-2.5 text-xs uppercase tracking-widest text-black dark:text-white transition-colors duration-300 hover:text-white dark:hover:text-black focus-visible:text-white dark:focus-visible:text-black"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 origin-left scale-x-0 bg-black dark:bg-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-focus-visible:scale-x-100"
              />
              <span className="relative z-10 inline-flex items-center gap-2">
                Open Full Archive
              </span>
            </Link>
          </div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground pt-1">
            Locked Original Voice Capsule • Append-Only Revisit Timeline • 100% Private Browser IndexedDB
          </p>
        </div>
      </section>

      {/* Zone A: Live "Then vs. Now" Mirror Spotlight */}
      {spotlight && (
        <section className="container-wide py-10 border-b border-separator" aria-label="Then vs. Now Mirror Spotlight">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Zone A · Live Mirror Spotlight
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight mt-1">
                {spotlight.title}
              </h2>
            </div>
            <Link
              to={`/work/${spotlight.id}`}
              className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-foreground hover:text-accent transition-colors"
            >
              Inspect Node <ArrowRight size={13} aria-hidden />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* THEN: Original Voice Capsule */}
            <div className="border border-separator bg-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span
                  className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 text-white"
                  style={{ backgroundColor: "var(--accent-capsule)" }}
                >
                  THEN · Original Voice Capsule
                </span>
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  {formatArtworkDate(spotlight.dateCreated)}
                </span>
              </div>
              <blockquote className="font-serif italic text-lg leading-relaxed text-foreground">
                “{spotlight.initialDriveNote}”
              </blockquote>
              {spotlight.audioUrl ? (
                <ArchivalAudioPlayer
                  src={spotlight.audioUrl}
                  variant="original"
                  durationSeconds={spotlight.audioMeta.durationSeconds}
                />
              ) : (
                <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  No original audio attached
                </p>
              )}
            </div>

            {/* NOW: Latest Revisit Reflection */}
            <div className="border border-separator bg-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span
                  className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 text-white"
                  style={{ backgroundColor: "var(--accent-drift)" }}
                >
                  NOW · Revisit Reflection
                </span>
                <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  {latestRevisit ? formatArtworkDate(latestRevisit.recordedAt) : "Awaiting revisit"}
                </span>
              </div>
              {latestRevisit ? (
                <>
                  {latestRevisit.note && (
                    <p className="font-serif italic text-lg leading-relaxed text-foreground">
                      “{latestRevisit.note}”
                    </p>
                  )}
                  <ArchivalAudioPlayer
                    src={latestRevisit.audioUrl}
                    variant="revisit"
                    durationSeconds={latestRevisit.durationSeconds}
                  />
                </>
              ) : (
                <div className="space-y-3 py-2">
                  <p className="text-sm text-muted-foreground">
                    No revisit reflection recorded yet. Listen to your original conviction and add how your thinking has shifted.
                  </p>
                  <Link
                    to={`/work/${spotlight.id}`}
                    className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-accent hover:underline"
                  >
                    <Mic size={13} aria-hidden /> Record Revisit
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Zone B: Unvisited Moments Queue */}
      {unvisited.length > 0 && <AwaitingReflectionIndex items={unvisited} />}

      {/* Zone C: Recent Archive Nodes Grid */}
      <section className="container-wide py-12 pb-24" aria-label="Recent Archive Nodes">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              Zone C · Archive Nodes
            </p>
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight mt-1">
              Recent Entries
            </h2>
          </div>

          <div className="flex overflow-x-auto no-scrollbar gap-2 pb-1" role="tablist" aria-label="Filter archive nodes">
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
                    "min-h-[44px] shrink-0 font-mono text-[10px] md:text-xs uppercase tracking-widest px-3.5 py-2 border transition-colors",
                    active
                      ? "bg-foreground text-background border-foreground"
                      : "border-separator text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Prominent + Archive New Artifact card */}
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="aspect-[4/3] border border-dashed border-separator bg-card/50 hover:border-foreground transition-colors p-6 flex flex-col items-center justify-center text-center gap-3 group"
          >
            <span className="w-10 h-10 border border-separator flex items-center justify-center group-hover:bg-accent group-hover:text-accent-foreground group-hover:border-accent transition-colors">
              <Plus size={18} aria-hidden />
            </span>
            <span className="font-mono text-xs uppercase tracking-widest text-foreground">
              + Archive New Artifact
            </span>
            <span className="text-xs text-muted-foreground max-w-[220px]">
              Lock a code breakthrough, proof, essay, sound, or spark in IndexedDB.
            </span>
          </button>

          {filteredNodes.map((artwork) => {
            const hasVisual = (artwork as Artwork & { hasVisualCover?: boolean }).hasVisualCover !== false;
            return (
              <Link
                key={artwork.id}
                to={`/work/${artwork.id}`}
                className="aspect-[4/3] block border border-separator overflow-hidden hover:border-foreground transition-colors group"
              >
                {hasVisual ? (
                  <div className="relative w-full h-full">
                    <ArchiveNodeImage artwork={artwork} />
                    <div className="absolute inset-x-0 bottom-0 bg-background/90 border-t border-separator p-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-wider truncate">
                        {artwork.title}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground shrink-0">
                        {artwork.eraLabel}
                      </span>
                    </div>
                  </div>
                ) : (
                  <ArtifactSpecimenCard artwork={artwork} />
                )}
              </Link>
            );
          })}
        </div>
      </section>

      <NewEntrySheet open={newOpen} onOpenChange={setNewOpen} />
    </Layout>
  );
};

export default Index;
