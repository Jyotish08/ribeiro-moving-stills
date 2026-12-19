import { describe, expect, it } from "vitest";
import { createLedgerEntry, getActiveDecisions } from "../../domain/decisions";
import { buildWorkspaceState } from "../../domain/projections";
import { buildCommit, RevisionConflictError } from "../../domain/revisions";

describe("revisions & ledger invariants", () => {
  it("requires a meaningful reason for rejected decisions and blocks unapproved AI proposals", () => {
    expect(() =>
      createLedgerEntry([], { contextId: "ctx-1", state: "rejected", text: "Drop feature" }, 1),
    ).toThrow(/reason/i);

    expect(() =>
      createLedgerEntry(
        [],
        {
          contextId: "ctx-1",
          state: "confirmed",
          text: "AI guess",
          source: { kind: "ai_proposal_approved" },
        },
        1,
      ),
    ).toThrow(/approval/i);
  });

  it("withdrawing a replacement decision does NOT resurrect a superseded decision", () => {
    const contextId = "ctx-rev";
    const d01 = createLedgerEntry([], { contextId, state: "confirmed", text: "Original rule" }, 2);
    const d02 = createLedgerEntry(
      [d01],
      { contextId, state: "confirmed", text: "Replacement rule", supersedes: "D01" },
      3,
    );

    const c1 = buildCommit({
      contextId,
      expectedRevision: 0,
      currentRevision: 0,
      author: "user",
      summary: "init",
      events: [
        {
          type: "context.created",
          context: {
            id: contextId,
            schemaVersion: 2,
            slug: "rev-test",
            name: "Rev Test",
            revision: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        },
      ],
    });
    const c2 = buildCommit({
      contextId,
      expectedRevision: 1,
      currentRevision: 1,
      author: "user",
      summary: "add d01",
      events: [{ type: "decision.added", entry: d01 }],
    });
    const c3 = buildCommit({
      contextId,
      expectedRevision: 2,
      currentRevision: 2,
      author: "user",
      summary: "supersede d01 with d02",
      events: [{ type: "decision.added", entry: d02 }],
    });
    const c4 = buildCommit({
      contextId,
      expectedRevision: 3,
      currentRevision: 3,
      author: "user",
      summary: "withdraw d02",
      events: [{ type: "decision.withdrawn", entryIdOrCode: "D02", withdrawnAt: "2026-01-02T00:00:00.000Z" }],
    });

    const state = buildWorkspaceState([c1, c2, c3, c4])!;
    const active = getActiveDecisions(state.decisions);
    expect(active).toHaveLength(0);

    expect(() =>
      buildCommit({
        contextId,
        expectedRevision: 2,
        currentRevision: 4,
        author: "user",
        summary: "stale write",
        events: [{ type: "decision.reinstated", entryIdOrCode: "D01" }],
      }),
    ).toThrow(RevisionConflictError);
  });
});
