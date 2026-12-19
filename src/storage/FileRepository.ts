import { createHash, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { buildAllProjections, buildWorkspaceState } from "../domain/projections.js";
import { buildCommit, formatCommitFilename } from "../domain/revisions.js";
import {
  createDomainId,
  slugifyName,
  type Asset,
  type AssetHash,
  type Context,
  type Id,
  type PendingProposal,
  type WorkspaceCommit,
  type WorkspaceState,
} from "../domain/types.js";
import type { CommitCommand, MemoryRepository, StoredAssetResult } from "./MemoryRepository.js";

export interface WorkspaceManifest {
  schemaVersion: 2;
  updatedAt: string;
  contexts: Record<string, { id: Id; slug: string; revision: number }>;
}

export function getDefaultMemoryDir(): string {
  const envDir = process.env.ARA_MEMORY_DIR?.trim();
  return envDir ? path.resolve(envDir) : path.join(os.homedir(), ".ara-memory");
}

function extForMime(mimeType: string, filename?: string): string {
  if (filename && filename.includes(".")) {
    const ext = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, "");
    if (ext && ext.length <= 10) return ext;
  }
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/webm": ".webm",
    "audio/mp4": ".m4a",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "application/pdf": ".pdf",
    "text/plain": ".txt",
    "text/markdown": ".md",
    "application/json": ".json",
  };
  return map[mimeType.split(";")[0].trim().toLowerCase()] ?? ".bin";
}

async function atomicWriteFile(filePath: string, content: string | Uint8Array): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpName = `${path.basename(filePath)}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  await fs.writeFile(tmpPath, content);
  try {
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

async function readTextIfExists(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw err;
  }
}

function parseJsonl<T>(raw: string | null): T[] {
  if (!raw) return [];
  const items: T[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    items.push(JSON.parse(trimmed) as T);
  }
  return items;
}

function serializeJsonl<T>(items: T[]): string {
  if (items.length === 0) return "";
  return `${items.map((item) => JSON.stringify(item)).join("\n")}\n`;
}

/**
 * Single-writer Node file-backed MemoryRepository rooted at ARA_MEMORY_DIR
 * (defaulting to ~/.ara-memory). Canonical approved history lives in commits/*.json;
 * all other files are rebuildable deterministic projections.
 */
export class FileRepository implements MemoryRepository {
  public readonly rootDir: string;
  private readonly writeLocks = new Map<string, Promise<unknown>>();

  constructor(rootDir?: string) {
    this.rootDir = rootDir ? path.resolve(rootDir) : getDefaultMemoryDir();
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.writeLocks.get(key) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    this.writeLocks.set(key, run);
    try {
      return await run;
    } finally {
      if (this.writeLocks.get(key) === run) {
        this.writeLocks.delete(key);
      }
    }
  }

  private get assetsDir(): string {
    return path.join(this.rootDir, "assets");
  }

  private get manifestPath(): string {
    return path.join(this.rootDir, "manifest.json");
  }

  public getContextDir(slug: string): string {
    const safe = slugifyName(slug);
    return path.join(this.rootDir, safe);
  }

  private async readManifest(): Promise<WorkspaceManifest> {
    const raw = await readTextIfExists(this.manifestPath);
    if (!raw) return { schemaVersion: 2, updatedAt: new Date().toISOString(), contexts: {} };
    try {
      return JSON.parse(raw) as WorkspaceManifest;
    } catch {
      return { schemaVersion: 2, updatedAt: new Date().toISOString(), contexts: {} };
    }
  }

  private async writeManifestEntry(ctx: Context): Promise<void> {
    const manifest = await this.readManifest();
    manifest.updatedAt = new Date().toISOString();
    manifest.contexts[ctx.id] = { id: ctx.id, slug: ctx.slug, revision: ctx.revision };
    await atomicWriteFile(this.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  private async resolveSlug(idOrSlug: Id): Promise<string | null> {
    const manifest = await this.readManifest();
    if (manifest.contexts[idOrSlug]) return manifest.contexts[idOrSlug].slug;
    for (const entry of Object.values(manifest.contexts)) {
      if (entry.slug === idOrSlug) return entry.slug;
    }

    // Fallback scan directories
    let dirEntries: Dirent[];
    try {
      dirEntries = await fs.readdir(this.rootDir, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return null;
      throw err;
    }
    for (const d of dirEntries) {
      if (!d.isDirectory() || d.name === "assets") continue;
      const raw = await readTextIfExists(path.join(this.rootDir, d.name, "context.json"));
      if (!raw) continue;
      try {
        const ctx = JSON.parse(raw) as { id?: string; slug?: string };
        if (ctx.id === idOrSlug || ctx.slug === idOrSlug || d.name === idOrSlug) {
          return d.name;
        }
      } catch {
        continue;
      }
    }
    return null;
  }

  public async readCommitsBySlug(slug: string): Promise<WorkspaceCommit[]> {
    const commitsDir = path.join(this.getContextDir(slug), "commits");
    let files: string[];
    try {
      files = await fs.readdir(commitsDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return [];
      throw err;
    }
    const commits: WorkspaceCommit[] = [];
    for (const file of files.filter((f) => f.endsWith(".json")).sort()) {
      const raw = await readTextIfExists(path.join(commitsDir, file));
      if (!raw) continue;
      commits.push(JSON.parse(raw) as WorkspaceCommit);
    }
    return commits.sort((a, b) => a.revision - b.revision);
  }

  public async rebuildProjections(slug: string, state: WorkspaceState): Promise<void> {
    const dir = this.getContextDir(slug);
    const derivedDir = path.join(dir, "derived");
    const momentsDir = path.join(dir, "moments");
    const prepsDir = path.join(dir, "preparations");
    const snapsDir = path.join(dir, "snapshots");
    const selsDir = path.join(dir, "selections");

    await Promise.all([
      fs.mkdir(derivedDir, { recursive: true }),
      fs.mkdir(momentsDir, { recursive: true }),
      fs.mkdir(prepsDir, { recursive: true }),
      fs.mkdir(snapsDir, { recursive: true }),
      fs.mkdir(selsDir, { recursive: true }),
    ]);

    const projections = buildAllProjections(state);
    await atomicWriteFile(
      path.join(dir, "context.json"),
      `${JSON.stringify(projections.contextJson, null, 2)}\n`,
    );
    await atomicWriteFile(path.join(dir, "decisions.jsonl"), projections.decisionsJsonl);
    await atomicWriteFile(path.join(dir, "current.md"), projections.currentMd);
    await atomicWriteFile(path.join(derivedDir, "working.md"), projections.workingMd);
    await atomicWriteFile(
      path.join(derivedDir, "state.json"),
      `${JSON.stringify(projections.derivedState, null, 2)}\n`,
    );

    for (const m of state.moments) {
      await atomicWriteFile(path.join(momentsDir, `${m.id}.json`), `${JSON.stringify(m, null, 2)}\n`);
    }
    for (const p of state.preparations) {
      await atomicWriteFile(path.join(prepsDir, `${p.id}.json`), `${JSON.stringify(p, null, 2)}\n`);
    }
    for (const s of state.snapshots) {
      await atomicWriteFile(path.join(snapsDir, `${s.id}.json`), `${JSON.stringify(s, null, 2)}\n`);
    }
    for (const sel of state.selections) {
      await atomicWriteFile(path.join(selsDir, `${sel.id}.json`), `${JSON.stringify(sel, null, 2)}\n`);
    }
    await atomicWriteFile(
      path.join(dir, "version-families.json"),
      `${JSON.stringify(state.versionFamilies, null, 2)}\n`,
    );

    await this.writeManifestEntry(state.context);
  }

  async listContexts(): Promise<Context[]> {
    let dirEntries: Dirent[];
    try {
      dirEntries = await fs.readdir(this.rootDir, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return [];
      throw err;
    }

    const contexts: Context[] = [];
    for (const d of dirEntries) {
      if (!d.isDirectory() || d.name === "assets") continue;
      const state = await this.getState(d.name);
      if (state) contexts.push(state.context);
    }
    return contexts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getContext(idOrSlug: Id): Promise<Context | null> {
    const state = await this.getState(idOrSlug);
    return state?.context ?? null;
  }

  async getRevision(idOrSlug: Id): Promise<number | null> {
    const ctx = await this.getContext(idOrSlug);
    return ctx ? ctx.revision : null;
  }

  async getCommits(idOrSlug: Id): Promise<WorkspaceCommit[]> {
    const slug = await this.resolveSlug(idOrSlug);
    if (!slug) return [];
    return this.readCommitsBySlug(slug);
  }

  async getState(idOrSlug: Id): Promise<WorkspaceState | null> {
    const slug = await this.resolveSlug(idOrSlug);
    if (!slug) return null;
    const commits = await this.readCommitsBySlug(slug);
    if (commits.length === 0) return null;

    const latestRev = commits[commits.length - 1].revision;
    const derivedPath = path.join(this.getContextDir(slug), "derived", "state.json");
    const derivedRaw = await readTextIfExists(derivedPath);
    if (derivedRaw) {
      try {
        const parsed = JSON.parse(derivedRaw) as WorkspaceState;
        if (parsed?.context?.revision === latestRev) {
          return parsed;
        }
      } catch {
        // Fall through to deterministic rebuild from commits/*.json
      }
    }

    const rebuilt = buildWorkspaceState(commits);
    if (rebuilt) {
      await this.rebuildProjections(slug, rebuilt);
    }
    return rebuilt;
  }

  async commit(
    command: CommitCommand,
  ): Promise<{ commit: WorkspaceCommit; state: WorkspaceState }> {
    return this.withLock(command.contextId, async () => {
      const createdEvent = command.events.find((e) => e.type === "context.created");
      const resolvedSlug =
        (await this.resolveSlug(command.contextId)) ??
        (createdEvent && createdEvent.type === "context.created"
          ? slugifyName(createdEvent.context.slug)
          : slugifyName(command.contextId));

      const existingCommits = await this.readCommitsBySlug(resolvedSlug);
      const currentRevision =
        existingCommits.length > 0
          ? existingCommits[existingCommits.length - 1].revision
          : 0;

      const nextCommit = buildCommit({
        contextId: command.contextId,
        expectedRevision: command.expectedRevision,
        currentRevision,
        author: command.author,
        summary: command.summary,
        events: command.events,
      });

      const dir = this.getContextDir(resolvedSlug);
      const commitPath = path.join(dir, "commits", formatCommitFilename(nextCommit.revision));
      await atomicWriteFile(commitPath, `${JSON.stringify(nextCommit, null, 2)}\n`);

      const updatedCommits = [...existingCommits, nextCommit].sort(
        (a, b) => a.revision - b.revision,
      );
      const nextState = buildWorkspaceState(updatedCommits);
      if (!nextState) {
        throw new Error("Commit did not produce a valid workspace state.");
      }

      await this.rebuildProjections(resolvedSlug, nextState);
      return { commit: nextCommit, state: nextState };
    });
  }

  async listPending(idOrSlug: Id): Promise<PendingProposal[]> {
    const slug = await this.resolveSlug(idOrSlug);
    if (!slug) return [];
    const raw = await readTextIfExists(path.join(this.getContextDir(slug), "pending.jsonl"));
    return parseJsonl<PendingProposal>(raw);
  }

  async stageProposal(
    idOrSlug: Id,
    proposal: Omit<PendingProposal, "id" | "contextId" | "stagedAt">,
  ): Promise<PendingProposal> {
    const slug = (await this.resolveSlug(idOrSlug)) ?? slugifyName(idOrSlug);
    return this.withLock(`pending:${slug}`, async () => {
      const pendingPath = path.join(this.getContextDir(slug), "pending.jsonl");
      const existing = parseJsonl<PendingProposal>(await readTextIfExists(pendingPath));
      const dup = existing.find((p) => p.fingerprint === proposal.fingerprint);
      if (dup) return dup;

      const ctx = await this.getContext(slug);
      const created: PendingProposal = {
        ...proposal,
        id: createDomainId("prop"),
        contextId: ctx?.id ?? idOrSlug,
        stagedAt: new Date().toISOString(),
      };
      await atomicWriteFile(pendingPath, serializeJsonl([...existing, created]));
      return created;
    });
  }

  async dismissProposal(idOrSlug: Id, proposalId: Id): Promise<boolean> {
    const slug = await this.resolveSlug(idOrSlug);
    if (!slug) return false;
    return this.withLock(`pending:${slug}`, async () => {
      const pendingPath = path.join(this.getContextDir(slug), "pending.jsonl");
      const existing = parseJsonl<PendingProposal>(await readTextIfExists(pendingPath));
      const next = existing.filter((p) => p.id !== proposalId);
      if (next.length === existing.length) return false;
      await atomicWriteFile(pendingPath, serializeJsonl(next));
      return true;
    });
  }

  async putAsset(
    bytes: Uint8Array,
    meta: Omit<Asset, "hash" | "sizeBytes" | "createdAt">,
  ): Promise<Asset> {
    const hash = createHash("sha256").update(bytes).digest("hex");
    const ext = extForMime(meta.mimeType, meta.originalFilename);
    const dataPath = path.join(this.assetsDir, `${hash}${ext}`);
    const metaPath = path.join(this.assetsDir, `${hash}.meta.json`);

    await fs.mkdir(this.assetsDir, { recursive: true });
    const existingData = await fs
      .access(dataPath)
      .then(() => true)
      .catch(() => false);
    if (!existingData) {
      await atomicWriteFile(dataPath, bytes);
    }

    const asset: Asset = {
      hash,
      mimeType: meta.mimeType,
      sizeBytes: bytes.byteLength,
      originalFilename: meta.originalFilename,
      isOriginal: meta.isOriginal,
      previewHash: meta.previewHash,
      transcript: meta.transcript,
      createdAt: new Date().toISOString(),
      extensions: meta.extensions,
    };

    const existingMeta = await readTextIfExists(metaPath);
    if (!existingMeta) {
      await atomicWriteFile(metaPath, `${JSON.stringify(asset, null, 2)}\n`);
    }
    return asset;
  }

  async getAsset(hash: AssetHash): Promise<StoredAssetResult | null> {
    const metaPath = path.join(this.assetsDir, `${hash}.meta.json`);
    const metaRaw = await readTextIfExists(metaPath);
    if (!metaRaw) return null;
    const asset = JSON.parse(metaRaw) as Asset;
    const ext = extForMime(asset.mimeType, asset.originalFilename);
    const dataPath = path.join(this.assetsDir, `${hash}${ext}`);
    try {
      const buf = await fs.readFile(dataPath);
      return { asset, bytes: new Uint8Array(buf) };
    } catch {
      return null;
    }
  }
}
