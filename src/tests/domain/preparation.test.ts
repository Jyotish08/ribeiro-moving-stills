import { describe, expect, it } from "vitest";
import { createMoment, createVersionFamily, setApprovedCurrentVersion } from "../../domain/moments";
import { buildHandoffSnapshot, resolvePreparation } from "../../domain/preparations";
import { buildWorkspaceState } from "../../domain/projections";
import { extractRequirementsFromText, linkItemToRequirement } from "../../domain/requirements";
import type { Preparation, WorkspaceCommit } from "../../domain/types";

describe("preparation domain", () => {
  it("resolves fixed_moment vs current_version distinctly and freezes immutable snapshots", () => {
    const contextId = "ctx-prep";
    const m1 = createMoment({ contextId, kind: "file", title: "Deck v1", originalFilename: "deck_v1.pdf", assetHash: "h1" });
    const m2 = createMoment({ contextId, kind: "file", title: "Deck v2", originalFilename: "deck_v2.pdf", assetHash: "h2" });
    let family = createVersionFamily(contextId, "deck", [m1.id, m2.id], m1.id);
    family = setApprovedCurrentVersion(family, m2.id);

    const commit: WorkspaceCommit = {
      id: "c1",
      contextId,
      revision: 1,
      parentRevision: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      author: "user",
      summary: "init",
      events: [
        {
          type: "context.created",
          context: {
            id: contextId,
            schemaVersion: 2,
            slug: "deck-space",
            name: "Deck Space",
            revision: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        },
        { type: "moment.added", moment: { ...m1, versionFamilyId: family.id } },
        { type: "moment.added", moment: { ...m2, versionFamilyId: family.id } },
        { type: "versionFamily.upserted", family },
      ],
    };

    const state = buildWorkspaceState([commit])!;
    const reqs = linkItemToRequirement(extractRequirementsFromText("- Include pitch deck"), "", m2.id);
    const linkedReqs = reqs.map((r) => ({ ...r, linkedItemIds: [m2.id] }));

    const prep: Preparation = {
      id: "prep-1",
      contextId,
      name: "Investor Send",
      requirements: linkedReqs,
      items: [
        { id: "r1", kind: "fixed_moment", targetId: m1.id },
        { id: "r2", kind: "current_version", targetId: family.id, versionFamilyId: family.id },
      ],
      includeDecisions: false,
      excludePrivate: true,
      excludeSuperseded: true,
      excludeUnrelatedVersions: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const resolved = resolvePreparation(state, prep);
    expect(resolved.items[0].resolvedId).toBe(m1.id);
    expect(resolved.items[0].status).toBe("replaced");
    expect(resolved.items[1].resolvedId).toBe(m2.id);
    expect(resolved.items[1].status).toBe("included");
    expect(resolved.missingRequirements).toEqual([]);

    const snapshot = buildHandoffSnapshot(state, prep);
    expect(snapshot.finalized).toBe(true);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.items)).toBe(true);
  });
});
