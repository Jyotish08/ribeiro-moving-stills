import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileRepository } from "../../storage/FileRepository";
import { createMoment } from "../../domain/moments";

describe("FileRepository parity & crash safety", () => {
  let tmpDir: string;
  let repo: FileRepository;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-v2-repo-"));
    repo = new FileRepository(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("writes canonical commits and rebuilds interrupted derived projections cleanly", async () => {
    const contextId = "ctx-parity";
    const asset = await repo.putAsset(new TextEncoder().encode("hello bytes"), {
      mimeType: "text/plain",
      originalFilename: "hello.txt",
      isOriginal: true,
    });
    const moment = createMoment({
      contextId,
      kind: "note",
      title: "Hello Note",
      assetHash: asset.hash,
      originalFilename: "hello.txt",
      mimeType: "text/plain",
    });

    const { state } = await repo.commit({
      contextId,
      expectedRevision: 0,
      author: "user",
      summary: "create space",
      events: [
        {
          type: "context.created",
          context: {
            id: contextId,
            schemaVersion: 2,
            slug: "parity-space",
            name: "Parity Space",
            revision: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        },
        { type: "asset.registered", asset },
        { type: "moment.added", moment },
      ],
    });

    expect(state.context.revision).toBe(1);

    // Simulate interrupted projection write by deleting derived/state.json and current.md
    const dir = repo.getContextDir("parity-space");
    await fs.rm(path.join(dir, "derived", "state.json"), { force: true });
    await fs.rm(path.join(dir, "current.md"), { force: true });

    const rebuilt = await repo.getState(contextId);
    expect(rebuilt?.context.revision).toBe(1);
    expect(rebuilt?.moments).toHaveLength(1);
    const md = await fs.readFile(path.join(dir, "current.md"), "utf8");
    expect(md).toContain("Parity Space");

    const fetchedAsset = await repo.getAsset(asset.hash);
    expect(new TextDecoder().decode(fetchedAsset!.bytes)).toBe("hello bytes");
  });
});
