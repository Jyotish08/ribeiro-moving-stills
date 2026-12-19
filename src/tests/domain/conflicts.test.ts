import { describe, expect, it } from "vitest";
import { createLedgerEntry, getActiveDecisions } from "../../domain/decisions";
import {
  areStructuredValuesConflicting,
  detectDecisionKeyConflicts,
  parseStructuredValue,
} from "../../domain/decisionKeys";
import { ReviewService } from "../../services/ReviewService";
import { classifyDiffItems } from "../../lib/memory/pullback";

describe("conflicts, duplicates, and withdrawal integrity", () => {
  it("parses structured values across string, number+unit, date, and boolean", () => {
    expect(parseStructuredValue("500-usd")).toMatchObject({
      type: "number",
      value: 500,
      unit: "usd",
    });
    expect(parseStructuredValue("2026-05-01")).toMatchObject({
      type: "date",
      value: "2026-05-01",
    });
    expect(parseStructuredValue("true")).toMatchObject({
      type: "boolean",
      value: true,
    });
    expect(areStructuredValuesConflicting("500-usd", "800-usd")).toBe(true);
    expect(areStructuredValuesConflicting("true", true)).toBe(false);
  });

  it("detects structuredValue conflicts on active entries sharing a decisionKey", () => {
    const d1 = createLedgerEntry(
      [],
      {
        contextId: "ctx-1",
        state: "confirmed",
        text: "Budget cap is $500",
        decisionKey: "project.budget",
        structuredValue: "500-usd",
      },
      1,
    );
    const d2 = createLedgerEntry(
      [d1],
      {
        contextId: "ctx-1",
        state: "confirmed",
        text: "Budget cap is $800",
        decisionKey: "project.budget",
        structuredValue: "800-usd",
      },
      2,
    );

    const conflicts = detectDecisionKeyConflicts([d1, d2]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].decisionKey).toBe("project.budget");
    expect(conflicts[0].codes).toEqual(["D01", "D02"]);
  });

  it("suppresses exact duplicates internally without losing new items", () => {
    const review = new ReviewService();
    const d1 = createLedgerEntry(
      [],
      { contextId: "ctx-1", state: "confirmed", text: "Keep footer minimal." },
      1,
    );

    expect(
      review.isExactDuplicate([d1], {
        state: "confirmed",
        text: "keep footer minimal",
      }),
    ).toBeTruthy();

    const diff = classifyDiffItems(
      [
        {
          tempId: "t1",
          selected: true,
          state: "confirmed",
          text: "Keep footer minimal",
        },
        {
          tempId: "t2",
          selected: true,
          state: "confirmed",
          text: "Use 12-column grid for desktop.",
        },
      ],
      [
        {
          id: "D01",
          contextId: "ctx-1",
          state: "confirmed",
          text: "Keep footer minimal.",
          createdAt: d1.createdAt,
          revision: 1,
        },
      ],
    );

    expect(diff[0].bucket).toBe("duplicate");
    expect(diff[0].item.selected).toBe(false);
    expect(diff[1].bucket).toBe("add");
  });

  it("never resurrects a superseded entry when its replacement is withdrawn", () => {
    const d1 = createLedgerEntry(
      [],
      { contextId: "ctx-1", state: "confirmed", text: "Old direction" },
      1,
    );
    const d2 = createLedgerEntry(
      [d1],
      {
        contextId: "ctx-1",
        state: "confirmed",
        text: "New direction",
        supersedes: d1.code,
      },
      2,
    );
    const withdrawnD2 = { ...d2, withdrawn: true, withdrawnAt: new Date().toISOString() };

    const active = getActiveDecisions([d1, withdrawnD2]);
    expect(active).toHaveLength(0);
  });
});
