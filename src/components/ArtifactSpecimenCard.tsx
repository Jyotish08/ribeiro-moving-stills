import type { Artwork } from "@/data/artworks";
import { TypographicCard } from "./TypographicCard";

interface ArtifactSpecimenCardProps {
  artwork: Artwork;
  className?: string;
}

export function ArtifactSpecimenCard({ artwork, className }: ArtifactSpecimenCardProps) {
  return <TypographicCard artwork={artwork} className={className} />;
}
