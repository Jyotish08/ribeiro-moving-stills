import { describe, expect, it } from "vitest";
import { compareHandoffs } from "../../domain/compareHandoffs";
import type { HandoffSnapshot } from "../../domain/types";
import { HandoffService } from "../../services/HandoffService";
import { IndexedDbRepository } from "../../storage/IndexedDbRepository";

function makeSnapshot(overrides: Partial<HandoffSnapshot>): HandoffSnapshot {
  return {
    id: "snap-1",
    contextId: "ctx-1",
    preparationId: "prep-1",
    contextRevision: 1,
    title: "Weekly Review",
    createdAt: "2026-01-01T00:00:00.000Z",
    finalized: true,
    markdown: "# Weekly Review\n",
    items: [],
    excludedCount: 0,
    missingRequirements: [],
    ...overrides,
  };
}

describe("compareHandoffs and factual cover notes", () => {
  it("computes added, removed, changed, unchanged, and changedDecisions deterministically", () => {
    const prev = makeSnapshot({
      id: "snap-1",
      contextRevision: 1,
      items: [
        {
          refId: "r-same",
          kind: "fixed_moment",
          resolvedId: "m-1",
          title: "Brief.pdf",
          summary: "Original brief",
          assetHash: "h1",
          visibility: "evidence_allowed",
          delivery: "file_attached",
          status: "included",
        },
        {
          refId: "r-ver",
          kind: "current_version",
          resolvedId: "m-2a",
          title: "Deck_v1.pdf",
          summary: "First draft",
          assetHash: "h2a",
          visibility: "evidence_allowed",
          delivery: "file_attached",
          status: "included",
        },
        {
          refId: "r-old-dec",
          kind: "decision",
          resolvedId: "d-1",
          title: "D01",
          summary: "Launch in April",
          visibility: "summary_allowed",
          delivery: "excerpt_included",
          status: "included",
        },
        {
          refId: "r-removed",
          kind: "fixed_moment",
          resolvedId: "m-9",
          title: "Scratch.txt",
          summary: "Removed note",
          visibility: "evidence_allowed",
          delivery: "excerpt_included",
          status: "included",
        },
      ],
    });

    const curr = makeSnapshot({
      id: "snap-2",
      contextRevision: 4,
      items: [
        {
          refId: "r-same",
          kind: "fixed_moment",
          resolvedId: "m-1",
          title: "Brief.pdf",
          summary: "Original brief",
          assetHash: "h1",
          visibility: "evidence_allowed",
          delivery: "file_attached",
          status: "included",
        },
        {
          refId: "r-ver",
          kind: "current_version",
          resolvedId: "m-2b",
          title: "Deck_v2.pdf",
          summary: "Approved final deck",
          assetHash: "h2b",
          visibility: "evidence_allowed",
          delivery: "file_attached",
          status: "included",
        },
        {
          refId: "r-old-dec",
          kind: "decision",
          resolvedId: "d-2",
          title: "D02",
          summary: "Launch in May",
          visibility: "summary_allowed",
          delivery: "excerpt_included",
          status: "included",
        },
        {
          refId: "r-new",
          kind: "fixed_moment",
          resolvedId: "m-3",
          title: "Outcome.md",
          summary: "Final outcome note",
          visibility: "evidence_allowed",
          delivery: "excerpt_included",
          status: "included",
        },
      ],
    });

    const diff = compareHandoffs(prev, curr);
    expect(diff.unchanged.map((i) => i.refId)).toEqual(["r-same"]);
    expect(diff.added.map((i) => i.refId)).toEqual(["r-new"]);
    expect(diff.removed.map((i) => i.refId)).toEqual(["r-removed"]);
    expect(diff.changed.map((c) => c.current.refId)).toEqual(["r-ver", "r-old-dec"]);
    expect(diff.changedDecisions.map((c) => c.current.refId)).toEqual(["r-old-dec"]);

    const service = new HandoffService(new IndexedDbRepository());
    const note = service.assembleCoverNote(curr, diff, "changes_only");
    expect(note).toContain("Changes since revision 1 (now revision 4):");
    expect(note).toContain("Outcome.md");
    expect(note).toContain("Deck_v2.pdf");
    expect(note).toContain("Uninspected media contents are not inferred");
  });
});
