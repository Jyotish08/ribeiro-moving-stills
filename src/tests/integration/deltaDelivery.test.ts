import { describe, expect, it } from "vitest";
import { buildRevisionDelta } from "../../domain/delta";
import { createLedgerEntry } from "../../domain/decisions";
import type { WorkspaceState } from "../../domain/types";

function makeState(): WorkspaceState {
  const d1 = createLedgerEntry(
    [],
    { contextId: "ctx-1", state: "confirmed", text: "Initial decision at rev 1." },
    1,
    "2026-01-01T00:00:00.000Z",
  );
  const d2 = createLedgerEntry(
    [d1],
    {
      contextId: "ctx-1",
      state: "confirmed",
      text: "Updated decision at rev 2.",
      supersedes: d1.code,
    },
    2,
    "2026-01-02T00:00:00.000Z",
  );
  return {
    context: {
      id: "ctx-1",
      schemaVersion: 2,
      slug: "delta-test",
      name: "Delta Test",
      revision: 2,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    },
    assets: {},
    moments: [],
    selections: [],
    versionFamilies: [],
    decisions: [d1, d2],
    preparations: [],
    snapshots: [],
  };
}

describe("revision-aware delta delivery", () => {
  it("returns only changes when sinceRevision is valid", () => {
    const state = makeState();
    const delta = buildRevisionDelta(state, 1);
    expect(delta.isFallbackFull).toBe(false);
    expect(delta.addedDecisions.map((d) => d.code)).toEqual(["D02"]);
    expect(delta.supersededDecisions.map((d) => d.code)).toEqual(["D01"]);
  });

  it("falls back to full current bundle on missing, future, or diverged revision", () => {
    const state = makeState();
    expect(buildRevisionDelta(state, undefined).isFallbackFull).toBe(true);
    expect(buildRevisionDelta(state, 99).isFallbackFull).toBe(true);
    expect(
      buildRevisionDelta(state, { contextId: "other-ctx", revision: 1 }).isFallbackFull,
    ).toBe(true);
  });
});
