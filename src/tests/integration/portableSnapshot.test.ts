import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ImportService } from "../../services/ImportService";
import { MemoryService } from "../../services/MemoryService";
import { PortableSnapshotService } from "../../services/PortableSnapshotService";
import { FileRepository } from "../../storage/FileRepository";

const tempDirs: string[] = [];

async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-p3-snap-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("portable ARA-independent snapshot export", () => {
  it("produces manifest.json, context.json, current.md, decisions.jsonl, assets/, and README.md", async () => {
    const dir = await makeTempDir();
    const repo = new FileRepository(dir);
    const importer = new ImportService(repo);
    const memory = new MemoryService(repo);

    const fileBytes = new TextEncoder().encode("Original unmodified document bytes");
    const mockFile = {
      name: "brief.txt",
      type: "text/plain",
      arrayBuffer: async () => fileBytes.buffer.slice(0),
    } as unknown as File;

    const imported = await importer.importItems([{ file: mockFile, title: "Brief" }]);
    const ctxId = imported.state.context.id;
    await memory.addDecision(ctxId, {
      state: "confirmed",
      text: "Keep export completely readable without ARA.",
    });

    const exporter = new PortableSnapshotService(repo);
    const snapshot = await exporter.buildSnapshotFiles(ctxId);

    const manifest = JSON.parse(snapshot.manifestJson) as { files: string[]; schemaVersion: number };
    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.files).toEqual(
      expect.arrayContaining([
        "manifest.json",
        "context.json",
        "current.md",
        "decisions.jsonl",
        "README.md",
      ]),
    );
    expect(snapshot.contextJson).toContain("Brief");
    expect(snapshot.currentMd).toContain("Keep export completely readable without ARA.");
    expect(snapshot.decisionsJsonl.trim().split("\n").length).toBeGreaterThanOrEqual(1);
    expect(snapshot.readmeMd).toContain("readable without ARA installed");
    expect(snapshot.assets).toHaveLength(1);
    expect(new TextDecoder().decode(snapshot.assets[0].bytes)).toBe(
      "Original unmodified document bytes",
    );
  });
});
