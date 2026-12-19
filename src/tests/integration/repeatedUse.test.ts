import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkPreparationVersions } from "../../domain/resolveVersions";
import { ExportService } from "../../services/ExportService";
import { HandoffService } from "../../services/HandoffService";
import { ImportService } from "../../services/ImportService";
import { MemoryService } from "../../services/MemoryService";
import { PreparationService } from "../../services/PreparationService";
import { FileRepository } from "../../storage/FileRepository";

const tempDirs: string[] = [];

async function makeTempRepo() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-p2-repeat-"));
  tempDirs.push(dir);
  return new FileRepository(dir);
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("repeated use integration flow", () => {
  it("resolves approved version (not unapproved draft), keeps earlier snapshot frozen, and blocks silent overwrite on older import", async () => {
    const repo = await makeTempRepo();
    const importer = new ImportService(repo);
    const memory = new MemoryService(repo);
    const preps = new PreparationService(repo);
    const handoffs = new HandoffService(repo);
    const exporter = new ExportService(repo);

    // 1. Capture v1 and v2, explicitly approve v1 as current
    const initial = await importer.importItems([
      { title: "Proposal_v1.md", text: "Version one scope." },
      { title: "Proposal_v2.md", text: "Version two draft." },
    ]);
    const ctxId = initial.state.context.id;
    const v1 = initial.addedMoments[0];
    const v2 = initial.addedMoments[1];

    const withFamily = await memory.setCurrentVersion(
      ctxId,
      "Proposal",
      [v1.id, v2.id],
      v1.id,
    );
    const familyId = withFamily.versionFamilies[0].id;

    // 2. Save a preparation referencing current_version, finalize snapshot #1
    const { preparation: savedPrep } = await preps.savePreparation(ctxId, {
      name: "Client Packet",
      items: [
        {
          id: "ref-proposal",
          kind: "current_version",
          targetId: familyId,
          versionFamilyId: familyId,
          label: "Proposal",
        },
      ],
    });
    const { pkg: firstPkg } = await handoffs.finalizeAndLinkSnapshot(ctxId, savedPrep);
    const firstSnapshotId = firstPkg.snapshot.id;
    const firstSnapshotItems = firstPkg.snapshot.items.map((i) => i.resolvedId);

    // 3. Export an earlier capsule at this revision
    const olderCapsule = await exporter.exportBundle(ctxId);
    const olderRevision = olderCapsule.state.context.revision;

    // 4. Add a newer unapproved draft v3 (must NOT be auto-selected!)
    const withV3 = await importer.importItems(
      [{ title: "Proposal_v3_unapproved.md", text: "Unapproved experiment." }],
      ctxId,
    );
    const v3 = withV3.addedMoments[0];

    const checkWhileV1Approved = checkPreparationVersions(withV3.state, savedPrep);
    expect(checkWhileV1Approved.notices[0].resolvedMomentId).toBe(v1.id);
    expect(checkWhileV1Approved.notices[0].resolvedMomentId).not.toBe(v3.id);

    // 5. Explicitly approve v2 as current (v3 still unapproved)
    const withV2Approved = await memory.setCurrentVersion(
      ctxId,
      "Proposal",
      [v1.id, v2.id, v3.id],
      v2.id,
      familyId,
    );

    const checkAfterV2Approved = checkPreparationVersions(withV2Approved, {
      ...savedPrep,
      lastSnapshotId: firstSnapshotId,
    });
    expect(checkAfterV2Approved.notices[0].resolvedMomentId).toBe(v2.id);
    expect(checkAfterV2Approved.notices[0].resolvedMomentId).not.toBe(v3.id);
    expect(checkAfterV2Approved.notices[0].changedSinceLastSnapshot).toBe(true);

    // 6. Earlier frozen snapshot stays untouched
    const reloadedState = await repo.getState(ctxId);
    const frozenSnap = reloadedState!.snapshots.find((s) => s.id === firstSnapshotId)!;
    expect(frozenSnap.items.map((i) => i.resolvedId)).toEqual(firstSnapshotItems);

    // 7. Importing older capsule does NOT silently overwrite newer local revision
    const revBeforeImport = reloadedState!.context.revision;
    expect(olderRevision).toBeLessThan(revBeforeImport);

    const inspection = await exporter.inspectImportedBundle(olderCapsule, repo);
    expect(inspection.status).toBe("incoming_older");
    expect(inspection.warning).toMatch(/older/i);

    const afterRestore = await exporter.restoreBundle(olderCapsule, repo);
    expect(afterRestore.context.revision).toBe(revBeforeImport);
    expect(afterRestore.versionFamilies[0].currentMomentId).toBe(v2.id);
  });
});
