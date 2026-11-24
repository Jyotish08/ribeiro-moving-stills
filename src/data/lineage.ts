import type { Artwork } from "./artworks";

export function filterByStatus(all: Artwork[], status: "piece" | "spark"): Artwork[] {
  return all.filter((a) => (a.status ?? "piece") === status);
}

export function getParent(current: Artwork, all: Artwork[]): Artwork | undefined {
  return all.find((a) => a.id === current.parentId && a.id !== current.id);
}

export function getChildren(current: Artwork, all: Artwork[]): Artwork[] {
  return all.filter((a) => a.parentId === current.id && a.id !== current.id);
}

export function getSiblings(current: Artwork, all: Artwork[]): Artwork[] {
  if (!getParent(current, all)) return [];
  return all.filter((a) => a.parentId === current.parentId && a.id !== current.id);
}

/** Root to current; missing parents and malformed archive cycles stop safely. */
export function getLineageChain(current: Artwork, all: Artwork[]): Artwork[] {
  const chain: Artwork[] = [];
  const seen = new Set<string>();
  let node: Artwork | undefined = current;
  while (node && !seen.has(node.id)) {
    seen.add(node.id);
    chain.unshift(node);
    node = getParent(node, all);
  }
  return chain;
}