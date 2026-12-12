import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Layout } from "@/components/Layout";
import { TypographicCard } from "@/components/TypographicCard";
import { InlineAudioPlayer } from "@/components/InlineAudioPlayer";
import { MilestoneLinkPill } from "@/components/MilestoneLinkPill";
import { getCoverImage, type Artwork } from "@/data/artworks";
import { useArtworks } from "@/data/artworkStore";
import { fetchPublicArtworksList } from "@/lib/publish";
import { isCloudMirrorConfigured } from "@/lib/supabase";
import { useResolvedMediaUrl } from "@/lib/media";
import {
  ExhibitBlockSchema,
  buildClientFallbackExhibit,
  toCompactExhibitItems,
  type RegisteredExhibitBlock,
} from "@/lib/exhibitRegistry";
import { cn } from "@/lib/utils";

const PRESETS = [
  "Systems & Code",
  "Visual & Sketches",
  "How thinking evolved",
  "Late-night sparks",
] as const;

function ExhibitCardImage({ artwork }: { artwork: Artwork }) {
  const src = useResolvedMediaUrl(getCoverImage(artwork));
  const [failed, setFailed] = useState(false);

  const isTypographic =
    artwork.hasVisualCover === false ||
    (artwork.mediaPreview.kind === "image" && artwork.mediaPreview.src === "/placeholder.svg") ||
    failed ||
    !src;

  if (isTypographic) {
    return <TypographicCard artwork={artwork} className="border-0" />;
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
        <span className="text-sm font-medium text-[#ECEAE4] truncate">{artwork.title}</span>
        {artwork.eraLabel && (
          <span className="font-mono-meta text-[11px] text-[#A3A098] shrink-0">
            {artwork.eraLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export default function Exhibit() {
  const localArtworks = useArtworks();
  const [publicCloudArtworks, setPublicCloudArtworks] = useState<Artwork[]>([]);
  const [activePrompt, setActivePrompt] = useState<string>(PRESETS[0]);
  const [promptInput, setPromptInput] = useState("");
  const [blocks, setBlocks] = useState<RegisteredExhibitBlock[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isCloudMirrorConfigured) return;
    fetchPublicArtworksList()
      .then((records) => {
        setPublicCloudArtworks(records.map((r) => r.payload_json.artwork));
      })
      .catch(() => {});
  }, []);

  const catalog = useMemo(() => {
    const source = publicCloudArtworks.length > 0 ? publicCloudArtworks : localArtworks;
    return source.filter((a) => a.status !== "spark");
  }, [publicCloudArtworks, localArtworks]);

  const byId = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);

  const curate = useCallback(
    async (promptText: string) => {
      const compact = toCompactExhibitItems(catalog);
      const fallback = buildClientFallbackExhibit(promptText, compact);
      if (compact.length === 0) {
        setBlocks(fallback);
        return;
      }

      setLoading(true);
      try {
        const res = await fetch("/api/exhibit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: promptText, items: compact }),
        });
        if (!res.ok) {
          setBlocks(fallback);
          return;
        }
        const data = (await res.json()) as { blocks?: unknown[] };
        if (!Array.isArray(data.blocks)) {
          setBlocks(fallback);
          return;
        }
        const validated = data.blocks
          .map((b) => ExhibitBlockSchema.safeParse(b))
          .filter((r) => r.success)
          .map((r) => r.data);

        setBlocks(validated.length > 0 ? validated : fallback);
      } catch {
        setBlocks(fallback);
      } finally {
        setLoading(false);
      }
    },
    [catalog],
  );

  useEffect(() => {
    curate(activePrompt);
  }, [activePrompt, curate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = promptInput.trim();
    if (!q) return;
    setActivePrompt(q);
    curate(q);
  };

  return (
    <Layout>
      <div className="container-wide py-10 md:py-14 space-y-12">
        {/* Quiet Preset Chips + Single Prompt Line (zero chat bubbles) */}
        <section className="space-y-4 border-b border-[var(--ara-hairline)] pb-6" aria-label="Exhibition lens">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((preset) => {
              const active = activePrompt === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setPromptInput("");
                    setActivePrompt(preset);
                  }}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs border transition-colors duration-150",
                    active
                      ? "bg-foreground text-background border-foreground font-medium"
                      : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground bg-card/60",
                  )}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-3 max-w-xl">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Ask for a quiet lens across your pieces…"
              className="flex-1 bg-transparent border-b border-[var(--ara-hairline)] py-2 text-sm text-foreground placeholder:text-muted-foreground/55 focus:outline-none focus:border-foreground/40"
            />
            <button
              type="submit"
              disabled={loading || !promptInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] px-3 py-1.5 text-xs text-foreground/85 hover:text-foreground disabled:opacity-40 transition-colors"
            >
              <span>{loading ? "Arranging…" : "Arrange"}</span>
              <ArrowRight size={12} aria-hidden />
            </button>
          </form>
        </section>

        {/* Registered 4-Component Exhibition Renderer */}
        <div className="space-y-12 animate-overlay-enter">
          {blocks.map((block, index) => {
            if (block.type === "ExhibitionHeader") {
              return (
                <header key={`hdr-${index}`} className="max-w-2xl space-y-2">
                  <h1 className="text-3xl md:text-4xl font-semibold tracking-[-0.03em] text-foreground">
                    {block.title}
                  </h1>
                  {block.note && (
                    <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
                      {block.note}
                    </p>
                  )}
                </header>
              );
            }

            if (block.type === "VoiceSpotlight") {
              const piece = byId.get(block.artifactId);
              if (!piece) return null;
              return (
                <section
                  key={`voice-${piece.id}-${index}`}
                  className="max-w-2xl space-y-4"
                  aria-label="Voice spotlight"
                >
                  {(block.quote || piece.initialDriveNote)?.trim() && (
                    <blockquote className="text-base md:text-lg leading-relaxed text-foreground/90 border-l border-[var(--ara-hairline-hi)] pl-4">
                      “{(block.quote || piece.initialDriveNote).trim()}”
                    </blockquote>
                  )}
                  <InlineAudioPlayer
                    seed={piece.id}
                    audioUrl={piece.audioUrl}
                    audioMeta={piece.audioMeta}
                    peaks={piece.waveformPeaks}
                    sealedUntil={piece.sealedUntil}
                    variant="original"
                    label={piece.title}
                  />
                </section>
              );
            }

            if (block.type === "ArtifactGrid") {
              const items = block.artifactIds
                .map((id) => byId.get(id))
                .filter((x): x is Artwork => Boolean(x));
              if (items.length === 0) return null;
              return (
                <section
                  key={`grid-${index}`}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
                  aria-label="Exhibited pieces"
                >
                  {items.map((artwork) => (
                    <Link
                      key={artwork.id}
                      to={`/work/${artwork.id}`}
                      className="group block aspect-[4/3] w-full overflow-hidden rounded-md border border-[var(--ara-hairline)] bg-card transition-colors duration-200 hover:border-[var(--ara-hairline-hi)]"
                    >
                      <ExhibitCardImage artwork={artwork} />
                    </Link>
                  ))}
                </section>
              );
            }

            if (block.type === "MilestoneRow") {
              if (block.items.length === 0) return null;
              return (
                <section
                  key={`milestones-${index}`}
                  className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-[var(--ara-hairline)]"
                  aria-label="Milestones"
                >
                  {block.items.map((item, idx) => (
                    <MilestoneLinkPill key={`${item.url}-${idx}`} item={item} />
                  ))}
                </section>
              );
            }

            return null;
          })}
        </div>
      </div>
    </Layout>
  );
}
