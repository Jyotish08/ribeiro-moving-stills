import { buildAllProjections } from "../domain/projections.js";
import type { Id } from "../domain/types.js";
import type { MemoryRepository } from "../storage/MemoryRepository.js";

export interface PortableSnapshotFiles {
  manifestJson: string;
  contextJson: string;
  currentMd: string;
  decisionsJsonl: string;
  readmeMd: string;
  assets: Array<{ filename: string; hash: string; bytes: Uint8Array; mimeType: string }>;
}

/**
 * Exports a readable, ARA-independent snapshot folder containing
 * `manifest.json`, `context.json`, `current.md`, `decisions.jsonl`,
 * `assets/`, and `README.md`.
 * Supports writing directly to a user-chosen OS-synced folder via File System
 * Access API where available, with honest manual download fallback.
 */
export class PortableSnapshotService {
  constructor(private readonly repo: MemoryRepository) {}

  async buildSnapshotFiles(contextId: Id): Promise<PortableSnapshotFiles> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const projections = buildAllProjections(state);

    const assets: PortableSnapshotFiles["assets"] = [];
    for (const hash of Object.keys(state.assets)) {
      const stored = await this.repo.getAsset(hash);
      if (!stored) continue;
      const safeName =
        stored.asset.originalFilename?.replace(/[^a-zA-Z0-9._-]+/g, "_") ||
        `${hash.slice(0, 12)}.bin`;
      assets.push({
        filename: `${hash.slice(0, 8)}-${safeName}`,
        hash,
        bytes: stored.bytes,
        mimeType: stored.asset.mimeType,
      });
    }

    const manifest = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      spaceId: state.context.id,
      slug: state.context.slug,
      name: state.context.name,
      revision: state.context.revision,
      files: [
        "manifest.json",
        "context.json",
        "current.md",
        "decisions.jsonl",
        "README.md",
        ...assets.map((a) => `assets/${a.filename}`),
      ],
    };

    const readmeMd = [
      `# ${state.context.name} — Portable ARA Snapshot`,
      "",
      `Exported at: ${manifest.exportedAt}`,
      `Revision: ${state.context.revision}`,
      "",
      "## Files in this folder",
      "- `manifest.json` — Export metadata and file list.",
      "- `context.json` — Space name, goal, and revision.",
      "- `current.md` — Human-readable summary of current decisions and materials.",
      "- `decisions.jsonl` — Append-only decision history (one JSON object per line).",
      "- `assets/` — Unmodified original uploaded files.",
      "",
      "These files are plain text and standard media — readable without ARA installed.",
      "",
    ].join("\n");

    return {
      manifestJson: `${JSON.stringify(manifest, null, 2)}\n`,
      contextJson: `${JSON.stringify(projections.contextJson, null, 2)}\n`,
      currentMd: projections.currentMd,
      decisionsJsonl: projections.decisionsJsonl,
      readmeMd,
      assets,
    };
  }

  /**
   * Writes the portable snapshot directly to a user-selected directory handle
   * (e.g. a local Drive/Dropbox/iCloud synced folder) when File System Access API
   * is available in the browser.
   */
  async writeToDirectoryHandle(
    contextId: Id,
    dirHandle: FileSystemDirectoryHandle,
  ): Promise<{ writtenFiles: number }> {
    const files = await this.buildSnapshotFiles(contextId);
    const writeText = async (
      parent: FileSystemDirectoryHandle,
      name: string,
      content: string,
    ) => {
      const fh = await parent.getFileHandle(name, { create: true });
      const writable = await fh.createWritable();
      await writable.write(content);
      await writable.close();
    };

    await writeText(dirHandle, "manifest.json", files.manifestJson);
    await writeText(dirHandle, "context.json", files.contextJson);
    await writeText(dirHandle, "current.md", files.currentMd);
    await writeText(dirHandle, "decisions.jsonl", files.decisionsJsonl);
    await writeText(dirHandle, "README.md", files.readmeMd);

    let writtenFiles = 5;
    if (files.assets.length > 0) {
      const assetsDir = await dirHandle.getDirectoryHandle("assets", { create: true });
      for (const asset of files.assets) {
        const fh = await assetsDir.getFileHandle(asset.filename, { create: true });
        const writable = await fh.createWritable();
        await writable.write(asset.bytes.slice());
        await writable.close();
        writtenFiles++;
      }
    }

    return { writtenFiles };
  }
}
