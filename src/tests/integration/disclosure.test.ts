import { describe, expect, it } from "vitest";
import { createLedgerEntry } from "../../domain/decisions";
import { evaluateDisclosure } from "../../domain/disclosure";
import { ContextBundleService } from "../../services/ContextBundleService";
import type { WorkspaceState } from "../../domain/types";

describe("disclosure policy scoping and reference_only truthfulness", () => {
  it("withholds private items independently and flags blocked required items without leaking text", () => {
    const secret = createLedgerEntry(
      [],
      {
        contextId: "ctx-1",
        state: "confirmed",
        text: "TOP-SECRET-CLIENT-NDA-VALUE",
        required: true,
        visibility: "private",
      },
      1,
    );
    const refOnly = createLedgerEntry(
      [secret],
      {
        contextId: "ctx-1",
        state: "evidence",
        text: "Large video recording",
        delivery: "reference_only",
        evidenceQuote: "SHOULD NOT APPEAR FOR REFERENCE ONLY",
        visibility: "evidence_allowed",
      },
      2,
    );

    const state: WorkspaceState = {
      context: {
        id: "ctx-1",
        schemaVersion: 2,
        slug: "disc-test",
        name: "Disclosure Test",
        revision: 2,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      assets: {},
      moments: [],
      selections: [],
      versionFamilies: [],
      decisions: [secret, refOnly],
      preparations: [],
      snapshots: [],
    };

    const bundle = new ContextBundleService().compile(state, { scope: "ai" });
    expect(bundle.markdown).not.toContain("TOP-SECRET-CLIENT-NDA-VALUE");
    expect(bundle.markdown).not.toContain("SHOULD NOT APPEAR FOR REFERENCE ONLY");
    expect(bundle.excludedPrivateEntryIds).toContain(secret.id);
    expect(bundle.blockedRequiredWarning).toMatch(/required item/i);
    expect(bundle.evidenceDeliveryStates[refOnly.id]).toBe("reference_only");
    expect(bundle.receipt.excludedPrivateEntryIds).toContain(secret.id);

    // Personal scope keeps private entries accessible
    const personal = evaluateDisclosure([secret, refOnly], "personal");
    expect(personal.included.map((d) => d.id)).toContain(secret.id);
  });
});
