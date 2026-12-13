import { describe, expect, it } from "vitest";
import { artworks } from "@/data/artworks";
import { buildArchive, EMPTY_STATE, mergeArtworks, parseArchive } from "@/data/artworkStore";
import { formatRelativeElapsed } from "./relativeTime";
import { detectLinkPlatform, fetchLinkMeta } from "./linkMeta";
import { createParser, type LibrarySpec } from "@openuidev/lang-core";
import openuiSpec from "./openui.spec.json";
import { buildClientFallbackExhibit, buildDeterministicOpenUIProgram, toCompactExhibitItems } from "./exhibitRegistry";
import { exhibitLibrary } from "./openui";
import { isBlockedIp } from "../../api/link-meta";

describe("relative elapsed time", () => {
  it("computes real elapsed time rather than a hardcoded string", () => {
    const now = new Date("2026-12-12T12:00:00Z");
    expect(formatRelativeElapsed("2026-12-12", now)).toBe("today");
    expect(formatRelativeElapsed("2026-12-11", now)).toBe("yesterday");
    expect(formatRelativeElapsed("2026-12-08", now)).toBe("4 days ago");
    expect(formatRelativeElapsed("2026-10-10", now)).toBe("2 months ago");
    expect(formatRelativeElapsed("2025-03-14", now)).toBe("1 year ago");
  });
});

describe("link metadata & SSRF protection", () => {
  it("detects social login-wall platforms immediately client-side", async () => {
    expect(detectLinkPlatform("https://www.instagram.com/reel/abc123/")).toEqual({
      platform: "instagram",
      domain: "instagram.com",
    });
    const ig = await fetchLinkMeta("https://instagram.com/reel/abc123/");
    expect(ig.needsCustomLabel).toBe(true);
    expect(ig.platform).toBe("instagram");
  });

  it("blocks private, loopback, and metadata IP ranges", () => {
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("10.0.0.5")).toBe(true);
    expect(isBlockedIp("172.16.4.1")).toBe(true);
    expect(isBlockedIp("192.168.1.1")).toBe(true);
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("::1")).toBe(true);
    expect(isBlockedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedIp("93.184.216.34")).toBe(false);
  });
});

describe("storyBlocks persistence & exhibit fallback", () => {
  it("round-trips storyBlocks through archive serialization and store merge", () => {
    const state = {
      ...EMPTY_STATE,
      stories: {
        "static-bloom": [
          { id: "p1", type: "prose" as const, text: "Kept the grain." },
          {
            id: "l1",
            type: "link-pill" as const,
            url: "https://github.com/example/repo",
            title: "example/repo",
            domain: "github.com",
            platform: "github" as const,
          },
        ],
      },
    };
    const parsed = parseArchive(JSON.stringify(buildArchive(state)));
    const merged = mergeArtworks(artworks, parsed).find((a) => a.id === "static-bloom");
    expect(merged?.storyBlocks).toHaveLength(2);
  });

  it("renders deterministic 4-component fallback exhibition blocks without AI filler", () => {
    const items = toCompactExhibitItems(artworks);
    const blocks = buildClientFallbackExhibit("Systems & Code", items);
    expect(blocks.some((b) => b.type === "ExhibitionHeader")).toBe(true);
    expect(blocks.some((b) => b.type === "ArtifactGrid")).toBe(true);
    expect(JSON.stringify(blocks)).not.toMatch(/tapestry|curated journey|unleash|elevate|seamless|breakthroughs|dive into|!/i);
  });

  it("emits valid OpenUI Lang matching the generated spec and browser library", () => {
    const spec = openuiSpec as unknown as LibrarySpec;
    expect(spec.root).toBe(exhibitLibrary.root);
    expect(Object.keys(spec.components).sort()).toEqual(Object.keys(exhibitLibrary.components).sort());

    const items = toCompactExhibitItems(artworks);
    const program = buildDeterministicOpenUIProgram("Systems & Code", items);
    const parser = createParser(spec.schema, spec.root);
    const parsed = parser.parse(program);

    expect(parsed.meta.incomplete).toBe(false);
    expect(parsed.meta.errors).toEqual([]);
    expect(parsed.meta.unresolved).toEqual([]);
    expect(parsed.meta.orphaned).toEqual([]);
    expect(parsed.root?.typeName).toBe("Exhibition");
  });
});
