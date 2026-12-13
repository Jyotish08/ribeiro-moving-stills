import { useState } from "react";
import { Link } from "react-router-dom";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { getCoverImage, type Artwork } from "@/data/artworks";
import { useResolvedMediaUrl } from "@/lib/media";
import { TypographicCard } from "@/components/TypographicCard";
import { InlineAudioPlayer } from "@/components/InlineAudioPlayer";
import { MilestoneLinkPill } from "@/components/MilestoneLinkPill";
import { useExhibitArtworksMap } from "./exhibitContext";

function ExhibitGridCard({ artwork }: { artwork: Artwork }) {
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

export const ExhibitionHeader = defineComponent({
  name: "ExhibitionHeader",
  description: "Editorial exhibition title and a quiet one-line curatorial note.",
  props: z.object({
    title: z.string().describe("Short editorial title for the curated view."),
    note: z.string().describe("One calm sentence explaining the thread across these pieces."),
  }),
  component: ({ props, bindSource }) => (
    <header className="max-w-2xl space-y-2" {...bindSource?.()}>
      <h1
        className="text-3xl md:text-4xl font-semibold tracking-[-0.03em] text-foreground"
        {...bindSource?.("title")}
      >
        {props.title}
      </h1>
      {props.note && (
        <p
          className="text-sm md:text-base text-muted-foreground leading-relaxed"
          {...bindSource?.("note")}
        >
          {props.note}
        </p>
      )}
    </header>
  ),
});

export const VoiceSpotlight = defineComponent({
  name: "VoiceSpotlight",
  description: "Highlights one artifact's original voice memo and pull-quote.",
  props: z.object({
    artifactId: z.string().describe("Exact ID of an artifact with hasAudio: true."),
    quote: z.string().optional().describe("Optional short pull-quote from the artifact."),
  }),
  component: ({ props, bindSource }) => {
    const byId = useExhibitArtworksMap();
    const piece = byId.get(props.artifactId);
    if (!piece) return null;
    const text = (props.quote || piece.initialDriveNote || "").trim();

    return (
      <section className="max-w-2xl space-y-4" aria-label="Voice spotlight" {...bindSource?.()}>
        {text && (
          <blockquote
            className="text-base md:text-lg leading-relaxed text-foreground/90 border-l border-[var(--ara-hairline-hi)] pl-4"
            {...bindSource?.("quote")}
          >
            “{text}”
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
  },
});

export const ArtifactGrid = defineComponent({
  name: "ArtifactGrid",
  description: "Uniform 4:3 grid of curated artifacts referenced by their exact IDs.",
  props: z.object({
    artifactIds: z.array(z.string()).describe("Array of existing artifact IDs to display."),
  }),
  component: ({ props, bindSource }) => {
    const byId = useExhibitArtworksMap();
    const items = (props.artifactIds ?? [])
      .map((id) => byId.get(id))
      .filter((item): item is Artwork => Boolean(item));
    if (items.length === 0) return null;

    return (
      <section
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
        aria-label="Exhibited pieces"
        {...bindSource?.()}
      >
        {items.map((artwork) => (
          <Link
            key={artwork.id}
            to={`/work/${artwork.id}`}
            className="group block aspect-[4/3] w-full overflow-hidden rounded-md border border-[var(--ara-hairline)] bg-card transition-colors duration-200 hover:border-[var(--ara-hairline-hi)]"
          >
            <ExhibitGridCard artwork={artwork} />
          </Link>
        ))}
      </section>
    );
  },
});

export const MilestoneItem = defineComponent({
  name: "MilestoneItem",
  description: "Single milestone link pill item.",
  props: z.object({
    url: z.string().describe("Exact URL from the artifact's links."),
    title: z.string().describe("Human-readable label for the link."),
    domain: z.string().describe("Short domain name, e.g. github.com."),
    platform: z.string().optional().describe("Platform identifier such as github, youtube, or web."),
  }),
  component: ({ props }) => (
    <MilestoneLinkPill
      item={{
        url: props.url,
        title: props.title,
        domain: props.domain,
        platform: props.platform,
      }}
    />
  ),
});

export const MilestoneRow = defineComponent({
  name: "MilestoneRow",
  description: "Horizontal row of milestone link pills.",
  props: z.object({
    items: z.array(MilestoneItem.ref).describe("MilestoneItem elements to render inline."),
  }),
  component: ({ props, renderNode, bindSource }) => {
    if (!props.items || props.items.length === 0) return null;
    return (
      <section
        className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-[var(--ara-hairline)]"
        aria-label="Milestones"
        {...bindSource?.()}
      >
        {renderNode(props.items)}
      </section>
    );
  },
});

export const Exhibition = defineComponent({
  name: "Exhibition",
  description: "Root container arranging exhibition sections vertically.",
  props: z.object({
    children: z.array(
      z.union([
        ExhibitionHeader.ref,
        VoiceSpotlight.ref,
        ArtifactGrid.ref,
        MilestoneRow.ref,
      ]),
    ),
  }),
  component: ({ props, renderNode, bindSource }) => (
    <div className="space-y-12" {...bindSource?.()}>
      {renderNode(props.children)}
    </div>
  ),
});

export const exhibitLibrary = createLibrary({
  id: "ara-exhibit",
  root: "Exhibition",
  components: [
    Exhibition,
    ExhibitionHeader,
    VoiceSpotlight,
    ArtifactGrid,
    MilestoneRow,
    MilestoneItem,
  ],
});
