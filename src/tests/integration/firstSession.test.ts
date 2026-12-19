import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { analyzeIntake, createMoment } from "../../domain/moments";
import { resolvePreparation } from "../../domain/preparations";
import { extractRequirementsFromText } from "../../domain/requirements";
import { ExportService } from "../../services/ExportService";
import { MemoryService } from "../../services/MemoryService";
import { PreparationService } from "../../services/PreparationService";
import { FileRepository } from "../../storage/FileRepository";

describe("first-session integration flow", () => {
  let tmpDir: string;
  let restoreDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-first-"));
    restoreDir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-restore-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
    await fs.rm(restoreDir, { recursive: true, force: true });
  });

  it("handles messy intake, dup/version detection, checklist, private exclusion, and byte-exact export/restore", async () => {
    const repo = new FileRepository(tmpDir);
    const memory = new MemoryService(repo);
    const preps = new PreparationService(repo);
    const exporter = new ExportService(repo);

    const space = await memory.createSpace("Launch Drop", { temporary: true });
    const ctxId = space.context.id;

    const sameBytes = new TextEncoder().encode("identical-pdf-bytes");
    const v2Bytes = new TextEncoder().encode("updated-pdf-bytes-v2");
    const assetA = await repo.putAsset(sameBytes, { mimeType: "application/pdf", originalFilename: "brief_v1.pdf", isOriginal: true });
    const assetB = await repo.putAsset(v2Bytes, { mimeType: "application/pdf", originalFilename: "brief_v2_final.pdf", isOriginal: true });

    const m1 = createMoment({ contextId: ctxId, kind: "file", originalFilename: "brief_v1.pdf", assetHash: assetA.hash });
    const m2 = createMoment({ contextId: ctxId, kind: "file", originalFilename: "brief_v1 (copy).pdf", assetHash: assetA.hash });
    const m3 = createMoment({ contextId: ctxId, kind: "file", originalFilename: "brief_v2_final.pdf", assetHash: assetB.hash });
    const mPrivate = createMoment({ contextId: ctxId, kind: "note", title: "Private Scratchpad", body: "Secret salary target", visibility: "private" });

    const committed = await repo.commit({
      contextId: ctxId,
      expectedRevision: space.context.revision,
      author: "user",
      summary: "drop messy items",
      events: [
        { type: "asset.registered", asset: assetA },
        { type: "asset.registered", asset: assetB },
        { type: "moment.added", moment: m1 },
        { type: "moment.added", moment: m2 },
        { type: "moment.added", moment: m3 },
        { type: "moment.added", moment: mPrivate },
      ],
    });

    const analysis = analyzeIntake(committed.state.moments);
    expect(analysis.exactDuplicates).toHaveLength(1);
    expect(analysis.possibleVersions.length).toBeGreaterThanOrEqual(1);

    const checklist = extractRequirementsFromText("- Attach final brief\n- Include contact note");
    expect(checklist).toHaveLength(2);

    const saved = await preps.savePreparation(ctxId, {
      name: "Client Packet",
      requirements: checklist,
      items: [
        { id: "i1", kind: "fixed_moment", targetId: m3.id },
        { id: "i2", kind: "fixed_moment", targetId: mPrivate.id },
      ],
      excludePrivate: true,
    });

    const preview = resolvePreparation(saved.state, saved.preparation);
    expect(preview.markdown).not.toContain("Secret salary target");
    expect(preview.excludedCount).toBeGreaterThanOrEqual(1);

    const bundle = await exporter.exportBundle(ctxId);
    const restoreRepo = new FileRepository(restoreDir);
    const restored = await exporter.restoreBundle(bundle, restoreRepo);
    expect(restored.moments).toHaveLength(4);
    const restoredAsset = await restoreRepo.getAsset(assetB.hash);
    expect(new TextDecoder().decode(restoredAsset!.bytes)).toBe("updated-pdf-bytes-v2");
  });
});
