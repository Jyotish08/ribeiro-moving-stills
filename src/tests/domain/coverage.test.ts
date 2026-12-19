import { describe, expect, it } from "vitest";
import { evaluateCoverageGuardrails, isEntryPassivelyCold } from "../../domain/coverage";
import { compileBundle } from "../../lib/memory/compiler";
import type { Context, LedgerEntry } from "../../lib/memory/types";

describe("coverage guardrails and passive cold cooling", () => {
  const ctx: Context = {
    id: "ctx-cov",
    name: "Coverage Test",
    slug: "coverage-test",
    revision: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  it("cools stale exploring items passively while leaving required items warm", () => {
    const nowMs = Date.parse("2026-03-01T00:00:00.000Z");
    const staleExploring = {
      id: "Q01",
      state: "exploring",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const pinnedExploring = {
      id: "Q02",
      state: "exploring",
      cold: false,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const requiredExploring = {
      id: "Q03",
      state: "exploring",
      required: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    expect(isEntryPassivelyCold(staleExploring, nowMs)).toBe(true);
    expect(isEntryPassivelyCold(pinnedExploring, nowMs)).toBe(false);
    expect(isEntryPassivelyCold(requiredExploring, nowMs)).toBe(false);
  });

  it("never silently drops required constraints and reports completeForRequiredConstraints", () => {
    const nowMs = Date.parse("2026-03-01T00:00:00.000Z");
    const entries: LedgerEntry[] = [
      {
        id: "D01",
        contextId: ctx.id,
        state: "confirmed",
        text: "MUST preserve original unmodified upload bytes at all times.",
        required: true,
        createdAt: "2026-02-20T00:00:00.000Z",
        revision: 1,
      },
      {
        id: "Q01",
        contextId: ctx.id,
        state: "exploring",
        text: "Old exploratory thought from two months ago.",
        createdAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      },
    ];

    const quick = compileBundle(ctx, entries, "quick", nowMs);
    expect(quick.includedEntries.some((e) => e.id === "D01")).toBe(true);
    expect(quick.includedEntries.some((e) => e.id === "Q01")).toBe(false);
    expect(quick.coldCount).toBe(1);
    expect(quick.coldEntryIds).toContain("Q01");
    expect(quick.completeForRequiredConstraints).toBe(true);
    expect(Array.isArray(quick.unresolvedConflictIds)).toBe(true);

    const incomplete = evaluateCoverageGuardrails({
      entries,
      includedIds: new Set(["Q01"]),
      maxTokens: 500,
      estimatedTokens: 100,
      unresolvedConflictIds: [],
      nowMs,
    });
    expect(incomplete.completeForRequiredConstraints).toBe(false);
    expect(incomplete.missingRequired.map((e) => e.id)).toEqual(["D01"]);
    expect(incomplete.warning).toMatch(/Incomplete coverage/i);
  });
});
