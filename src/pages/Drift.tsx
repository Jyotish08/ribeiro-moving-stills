import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Clock, FilterX, Mic } from "lucide-react";
import { Layout } from "@/components/Layout";
import { VoiceMemoPlayer } from "@/components/VoiceMemoPlayer";
import { MediumBadge } from "@/components/MediumBadge";
import { useArtworks, useStoreReady } from "@/data/artworkStore";
import {
  MEDIUM_LABELS,
  formatArtworkDate,
  formatDuration,
} from "@/data/artworks";
import {
  groupEras,
  getDriftPairs,
  getUnvisitedTimeCapsules,
  filterDriftPairsByEra,
  filterCapsulesByEra,
} from "@/data/drift";
import { cn } from "@/lib/utils";

export default function Drift() {
  const ready = useStoreReady();
  const allArtworks = useArtworks();
  const [selectedEra, setSelectedEra] = useState<string | null>(null);

  const eraSnapshots = useMemo(() => groupEras(allArtworks), [allArtworks]);
  const allPairs = useMemo(() => getDriftPairs(allArtworks), [allArtworks]);
  const allCapsules = useMemo(() => getUnvisitedTimeCapsules(allArtworks), [allArtworks]);

  const displayedPairs = useMemo(
    () => filterDriftPairsByEra(allPairs, selectedEra),
    [allPairs, selectedEra],
  );

  const displayedCapsules = useMemo(
    () => filterCapsulesByEra(allCapsules, selectedEra),
    [allCapsules, selectedEra],
  );

  const toggleEra = (eraLabel: string) => {
    setSelectedEra((prev) => (prev === eraLabel ? null : eraLabel));
  };

  if (!ready) {
    return (
      <Layout showEchelonFooter>
        <div className="container-wide py-24 min-h-[60vh] flex items-center justify-center">
          <p className="text-label animate-pulse">Loading reflection archive…</p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout showEchelonFooter>
      <div className="container-wide py-16 md:py-24 space-y-20 md:space-y-28">
        {/* Page Header */}
        <header className="space-y-6 max-w-3xl animate-fade-in-up">
          <p className="text-xs text-muted-foreground">Reflections</p>
          <h1 className="text-display text-foreground">
            How thinking shifted
          </h1>
          <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
            Listening back to early conviction beside where the work arrived.
          </p>
        </header>

        {/* 1. Era Snapshot Strip */}
        <section aria-labelledby="eras-heading" className="space-y-6 animate-fade-in-up">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-separator pb-4">
            <div>
              <p id="eras-heading" className="text-label">
                Chronology & Eras
              </p>
              <h2 className="font-display text-xl md:text-2xl font-semibold text-foreground mt-1">
                Chapters of Making
              </h2>
            </div>
            {selectedEra && (
              <button
                type="button"
                onClick={() => setSelectedEra(null)}
                className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <FilterX size={14} aria-hidden /> Showing: {selectedEra} (Clear filter)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {eraSnapshots.map((era) => {
              const active = selectedEra === era.eraLabel;
              return (
                <button
                  key={era.eraLabel}
                  type="button"
                  onClick={() => toggleEra(era.eraLabel)}
                  aria-pressed={active}
                  className={cn(
                    "text-left p-5 border transition-all duration-200 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-accent bg-accent/5 ring-1 ring-accent"
                      : "border-separator hover:border-foreground/40 bg-card/40 hover:bg-card/70",
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-display text-lg font-semibold text-foreground leading-snug">
                        {era.eraLabel}
                      </p>
                      {active && (
                        <span className="w-2 h-2 rounded-full bg-accent shrink-0 mt-1.5" aria-hidden />
                      )}
                    </div>
                    <p className="text-xs uppercase tracking-widest text-muted-foreground">
                      {era.count} {era.count === 1 ? "work" : "works"}
                    </p>
                  </div>

                  <div className="mt-4 pt-4 border-t border-separator/60 space-y-1.5 text-xs">
                    {era.dominantMediums.length > 0 && (
                      <p className="text-muted-foreground truncate">
                        <span className="text-foreground/70">Mediums: </span>
                        {era.dominantMediums.map((m) => MEDIUM_LABELS[m] || m).join(", ")}
                      </p>
                    )}
                    {era.topEmotions.length > 0 && (
                      <p className="text-muted-foreground truncate">
                        <span className="text-foreground/70">Feelings: </span>
                        {era.topEmotions.join(", ")}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. "Then vs. Now" Audio Pairs */}
        <section aria-labelledby="pairs-heading" className="space-y-8 animate-fade-in-up">
          <div className="space-y-2 border-b border-separator pb-4">
            <p id="pairs-heading" className="text-label">
              Then vs. Now
            </p>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-foreground">
              Audio Pairs & Revisit Notes
            </h2>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Listen back-to-back: the in-the-moment drive of creation paired with later reflections
              or branched directions.
            </p>
          </div>

          {displayedPairs.length === 0 ? (
            <div className="p-8 border border-dashed border-separator text-center space-y-3">
              <p className="font-display text-lg text-foreground">
                {selectedEra
                  ? `No revisit pairs or branches in “${selectedEra}” yet.`
                  : "No pieces have been revisited or branched yet."}
              </p>
              <p className="text-sm text-muted-foreground">
                Record a revisit note on any piece or branch into a new direction to see it paired here.
              </p>
              {selectedEra && (
                <button
                  type="button"
                  onClick={() => setSelectedEra(null)}
                  className="text-xs uppercase tracking-widest text-accent hover:underline mt-2 inline-block"
                >
                  View all eras
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-10 md:space-y-12">
              {displayedPairs.map(({ piece, now }) => (
                <article
                  key={`${piece.id}-${now.recordedAt}`}
                  className="border border-separator p-6 md:p-8 space-y-6 bg-card/20"
                >
                  {/* Pair Header */}
                  <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-separator/60 pb-4">
                    <div className="flex items-center gap-3">
                      <Link
                        to={`/work/${piece.id}`}
                        className="font-display text-2xl md:text-3xl font-semibold text-foreground hover-highlight transition-colors flex items-center gap-1.5"
                      >
                        {piece.title}
                        <ArrowUpRight size={18} className="text-muted-foreground" aria-hidden />
                      </Link>
                      {piece.status === "spark" && (
                        <span className="text-xs uppercase tracking-widest border border-current px-2 py-0.5 text-muted-foreground">
                          Spark
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs uppercase tracking-widest text-muted-foreground">
                      <span>{piece.eraLabel}</span>
                      <MediumBadge medium={piece.medium} />
                    </div>
                  </div>

                  {/* Dual Audio Columns: Then vs Now */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* THEN */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-xs uppercase tracking-widest text-muted-foreground">
                        <span className="font-semibold text-foreground/90">Then</span>
                        <span>
                          {formatArtworkDate(piece.dateCreated, "long")}
                          {piece.emotionTag ? ` · ${piece.emotionTag}` : ""}
                        </span>
                      </div>

                      {piece.initialDriveNote?.trim() && (
                        <blockquote className="text-base md:text-lg text-foreground/90 leading-relaxed min-h-[3rem] border-l border-[var(--ara-hairline-hi)] pl-4 py-1">
                          “{piece.initialDriveNote.trim()}”
                        </blockquote>
                      )}

                      <VoiceMemoPlayer
                        seed={`${piece.id}-then`}
                        size="compact"
                        audioUrl={piece.audioUrl}
                        audioMeta={piece.audioMeta}
                        sealedUntil={piece.sealedUntil}
                        label={`Original memo for ${piece.title}`}
                      />
                    </div>

                    {/* NOW */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-xs uppercase tracking-widest text-muted-foreground">
                        <span className="font-semibold text-foreground/90">
                          {now.kind === "revisit" ? "Now · Revisit" : "Now · Branch"}
                        </span>
                        <span>{formatArtworkDate(now.recordedAt, "long")}</span>
                      </div>

                      <blockquote className="font-serif text-base md:text-lg italic text-foreground leading-relaxed min-h-[4rem] border-l-2 border-accent pl-4 py-1">
                        “{now.note}”
                      </blockquote>

                      <VoiceMemoPlayer
                        seed={`${piece.id}-now-${now.kind}-${now.recordedAt}`}
                        size="compact"
                        audioUrl={now.audioUrl}
                        audioMeta={now.audioMeta}
                        sealedUntil={now.kind === "branch" ? now.branchPiece?.sealedUntil : undefined}
                        label={`Latest reflection for ${piece.title}`}
                      />

                      {now.kind === "branch" && now.branchPiece && (
                        <div className="pt-2 text-right">
                          <Link
                            to={`/work/${now.branchPiece.id}`}
                            className="inline-flex items-center gap-1 text-xs uppercase tracking-widest text-muted-foreground hover-highlight"
                          >
                            Explore branched work “{now.branchPiece.title}” →
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 3. Unvisited Time Capsules */}
        <section aria-labelledby="capsules-heading" className="space-y-6 pt-4 animate-fade-in-up">
          <div className="space-y-2 border-b border-separator pb-4">
            <p id="capsules-heading" className="text-label">
              Time Capsules
            </p>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-foreground">
              Unvisited Moments
            </h2>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Works captured with an original voice memo that have zero revisit notes.
              Open any piece to record your thoughts back to that day.
            </p>
          </div>

          {displayedCapsules.length === 0 ? (
            <div className="p-8 border border-dashed border-separator text-center space-y-2 text-sm text-muted-foreground">
              <p className="font-display text-base text-foreground">
                {selectedEra
                  ? `All pieces in “${selectedEra}” have been revisited.`
                  : "All recorded pieces have at least one revisit note."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayedCapsules.map((capsule) => (
                <div
                  key={capsule.id}
                  className="border border-separator p-5 md:p-6 flex flex-col justify-between space-y-5 bg-card/20 hover:border-foreground/30 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs uppercase tracking-widest text-muted-foreground">
                      <span>{capsule.eraLabel}</span>
                      <span>{formatArtworkDate(capsule.dateCreated)}</span>
                    </div>

                    <Link
                      to={`/work/${capsule.id}`}
                      className="font-display text-xl font-semibold text-foreground hover-highlight block"
                    >
                      {capsule.title}
                    </Link>

                    {capsule.emotionTag && (
                      <p className="text-xs uppercase tracking-widest text-muted-foreground">
                        Feeling: {capsule.emotionTag}
                      </p>
                    )}

                    {capsule.initialDriveNote?.trim() && (
                      <blockquote className="text-sm text-muted-foreground line-clamp-3">
                        “{capsule.initialDriveNote.trim()}”
                      </blockquote>
                    )}
                  </div>

                  <div className="space-y-3 pt-4 border-t border-separator/60">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock size={13} aria-hidden />
                      <span>Original memo: {formatDuration(capsule.audioMeta.durationSeconds)}</span>
                    </div>

                    <Link
                      to={`/work/${capsule.id}`}
                      className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-accent hover:underline font-medium"
                    >
                      <Mic size={13} aria-hidden /> Open & record reflection →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
