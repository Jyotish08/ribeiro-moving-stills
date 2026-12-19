import { describe, expect, it } from "vitest";
import { migrateSandboxV1ToEvents } from "../../lib/migration/sandboxV1";

describe("sandboxV1 migration", () => {
  it("maps v1 context and entries idempotently while preserving unknown fields", () => {
    const v1Context = {
      id: "ctx-legacy-1",
      name: "Legacy Context",
      slug: "legacy-context",
      revision: 3,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      customFlag: "keep-me",
    };

    const v1Entries = [
      {
        id: "D01",
        contextId: "ctx-legacy-1",
        state: "confirmed" as const,
        text: "Stay local-first.",
        disclosure: "bundle_eligible" as const,
        createdAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
        extraMeta: { note: "preserved" },
      },
    ];

    const first = migrateSandboxV1ToEvents(v1Context, v1Entries);
    expect(first).toHaveLength(2);
    expect(first[0].type).toBe("context.created");
    if (first[0].type === "context.created") {
      expect(first[0].context.schemaVersion).toBe(2);
      expect(first[0].context.extensions?.customFlag).toBe("keep-me");
    }
    if (first[1].type === "decision.added") {
      expect(first[1].entry.code).toBe("D01");
      expect(first[1].entry.extensions?.extraMeta).toEqual({ note: "preserved" });
    }

    const second = migrateSandboxV1ToEvents(v1Context, v1Entries, {
      existingContext: true,
      existingDecisionIds: new Set(["mig-ctx-legacy-1-D01"]),
    });
    expect(second).toHaveLength(0);
  });
});
