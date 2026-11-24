import { MEDIUM_LABELS, type Artwork, type Medium } from "./artworks";

export type FilterDimension = "medium" | "era" | "emotion";

export interface ArtworkFilter {
  dimension: FilterDimension;
  value: string;
}

export const FILTER_DIMENSION_LABELS: Record<FilterDimension, string> = {
  medium: "Medium",
  era: "Era",
  emotion: "Feeling",
};

const MEDIUM_ORDER = Object.keys(MEDIUM_LABELS) as Medium[];

function valueOf(a: Artwork, dimension: FilterDimension): string {
  return dimension === "medium" ? a.medium : dimension === "era" ? a.eraLabel : a.emotionTag;
}

/** Distinct values present in `list` for a dimension (mediums in fixed order, others newest first). */
export function filterOptions(list: Artwork[], dimension: FilterDimension): { value: string; label: string }[] {
  if (dimension === "medium") {
    const present = new Set(list.map((a) => a.medium));
    return MEDIUM_ORDER.filter((m) => present.has(m)).map((m) => ({ value: m, label: MEDIUM_LABELS[m] }));
  }
  const seen = new Set<string>();
  const out: { value: string; label: string }[] = [];
  for (const a of list) {
    const v = valueOf(a, dimension).trim();
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push({ value: v, label: v });
    }
  }
  return out;
}

export function filterArtworks(list: Artwork[], filter: ArtworkFilter | null): Artwork[] {
  if (!filter) return list;
  return list.filter((a) => valueOf(a, filter.dimension).trim() === filter.value);
}

/** Pieces whose original memo can be played, in the same order. */
export function playableQueue(list: Artwork[]): Artwork[] {
  return list.filter((a) => !!a.audioUrl);
}
