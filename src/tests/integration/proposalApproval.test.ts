import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ContextBundleService } from "../../services/ContextBundleService";
import { MemoryService } from "../../services/MemoryService";
import { ProposalService } from "../../services/ProposalService";
import { FileRepository } from "../../storage/FileRepository";

const tempDirs: string[] = [];

async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-p3-prop-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("persistent proposal approval and stale-revision reassessment", () => {
  it("persists AI proposal across restart, flags stale baseRevision, and commits only on human approval", async () => {
    const dir = await makeTempDir();
    const repo1 = new FileRepository(dir);
    const memory1 = new MemoryService(repo1);
    const proposals1 = new ProposalService(repo1);

    const space = await memory1.createSpace("Editorial Launch");
    const ctxId = space.context.id;
    const baseRev = space.context.revision;

    // AI stages a proposal against baseRev
    const staged = await proposals1.stageProposal(ctxId, {
      fingerprint: "confirmed|use serif headlines||",
      state: "confirmed",
      text: "Use serif headlines for the cover.",
      sourceActor: "mcp-client",
      basedOnRevision: baseRev,
    });

    // Human makes another change advancing the revision
    await memory1.addDecision(ctxId, {
      state: "confirmed",
      text: "Publish in Q2.",
    });

    // Simulate process restart with a brand new FileRepository instance
    const repo2 = new FileRepository(dir);
    const proposals2 = new ProposalService(repo2);

    const reassessed = await proposals2.listReassessedProposals(ctxId);
    expect(reassessed).toHaveLength(1);
    expect(reassessed[0].proposal.id).toBe(staged.id);
    expect(reassessed[0].isStale).toBe(true);
    expect(reassessed[0].staleReason).toMatch(/revision/i);

    // Non-human actor cannot approve
    await expect(
      proposals2.approveProposalAsHuman(ctxId, staged.id, {
        actor: "ai" as "human",
      }),
    ).rejects.toThrow(/human/i);

    // Human approves -> revision increments & bundle reflects approved decision
    const revBefore = (await repo2.getRevision(ctxId))!;
    const afterApproval = await proposals2.approveProposalAsHuman(ctxId, staged.id, {
      actor: "human",
    });
    expect(afterApproval.context.revision).toBe(revBefore + 1);
    expect(await repo2.listPending(ctxId)).toHaveLength(0);

    const bundle = new ContextBundleService().compile(afterApproval, { scope: "ai" });
    expect(bundle.markdown).toContain("Use serif headlines for the cover.");
  });
});
