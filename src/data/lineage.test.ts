import { describe, expect, it } from "vitest";
import { artworks, type Artwork } from "./artworks";
import { filterByStatus, getParent, getChildren, getSiblings, getLineageChain } from "./lineage";

const root: Artwork = { ...artworks[0], id: "root" };
const spark: Artwork = { ...root, id: "spark", status: "spark", parentId: "root" };
const piece: Artwork = { ...root, id: "piece", parentId: "spark" };
const sibling: Artwork = { ...root, id: "sibling", parentId: "spark" };
const all = [root, spark, piece, sibling];

describe("creative lineage", () => {
  it("older entries default to finished pieces, separate from Sparks", () => {
    expect(filterByStatus(all, "piece").map((a) => a.id)).toEqual(["root", "piece", "sibling"]);
    expect(filterByStatus(all, "spark").map((a) => a.id)).toEqual(["spark"]);
  });
  it("finds the direct parent", () => {
    expect(getParent(piece, all)?.id).toBe("spark");
    expect(getParent(root, all)).toBeUndefined();
  });
  it("returns only direct branches, not descendants", () => {
    expect(getChildren(root, all).map((a) => a.id)).toEqual(["spark"]);
    expect(getChildren(spark, all).map((a) => a.id)).toEqual(["piece", "sibling"]);
  });
  it("returns siblings without including the current direction or unrelated roots", () => {
    expect(getSiblings(piece, all).map((a) => a.id)).toEqual(["sibling"]);
    expect(getSiblings(root, all)).toEqual([]);
  });
  it("walks from root through Spark to current piece", () => {
    expect(getLineageChain(piece, all).map((a) => a.id)).toEqual(["root", "spark", "piece"]);
  });
  it("handles missing parents and cycles without hanging", () => {
    expect(getLineageChain({ ...piece, parentId: "missing" }, all).map((a) => a.id)).toEqual(["piece"]);
    const cycle = [{ ...root, parentId: "spark" }, spark];
    expect(getLineageChain(spark, cycle).map((a) => a.id)).toEqual(["root", "spark"]);
  });
  it("sample directions make a comparison available immediately", () => {
    expect(getChildren(artworks[0], artworks).map((a) => a.id)).toEqual(["tidal-memory", "moodboard-os"]);
  });
});