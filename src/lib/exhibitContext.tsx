import { createContext, useContext } from "react";
import type { Artwork } from "@/data/artworks";

const ExhibitArtworkContext = createContext<Map<string, Artwork>>(new Map());

export const ExhibitArtworkProvider = ExhibitArtworkContext.Provider;

export function useExhibitArtworksMap(): Map<string, Artwork> {
  return useContext(ExhibitArtworkContext);
}
