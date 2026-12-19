import { randomUUID } from 'node:crypto';
import type { Dirent } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { compileBundle, getActiveEntries } from '../lib/memory/compiler.js';
import { computeProposalFingerprint } from '../lib/memory/pullback.js';
import type { MemoryStore } from '../lib/memory/store.js';
import {
  Context,
  ContextSnapshot,
  DeliveryReceipt,
  EvidenceRef,
  LedgerEntry,
  NewEntryInput,
  PendingUpdateRecord,
  getNextEntryId,
  normalizeDecisionKey,
  slugify,
} from '../lib/memory/types.js';

export interface StagePendingResult {
  staged: PendingUpdateRecord[];
  duplicatesSkipped: number;
  pending: PendingUpdateRecord[];
}

export interface ContextPaths {
  dir: string;
  contextJson: string;
  decisionsJsonl: string;
  pendingJsonl: string;
  receiptsJsonl: string;
  currentMd: string;
}

export function getDefaultMemoryDir(): string {
  const envDir = process.env.ARA_MEMORY_DIR?.trim();
  return envDir ? path.resolve(envDir) : path.join(os.homedir(), '.ara-memory');
}

async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpName = `${path.basename(filePath)}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  await fs.writeFile(tmpPath, content, 'utf8');
  try {
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

async function readTextIfExists(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function parseJsonlStrict<T>(raw: string | null, fileLabel: string): T[] {
  if (!raw) return [];
  const items: T[] = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    try {
      items.push(JSON.parse(trimmed) as T);
    } catch (err) {
      throw new Error(
        `Corrupt JSONL record in ${fileLabel} at line ${i + 1}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return items;
}

function serializeJsonl<T>(items: T[]): string {
  if (items.length === 0) return '';
  return `${items.map((item) => JSON.stringify(item)).join('\n')}\n`;
}

function isSafeSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

function sanitizeMomentIds(ids?: unknown): string[] | undefined {
  if (!Array.isArray(ids)) return undefined;
  const cleaned = Array.from(
    new Set(
      ids
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  );
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeEvidenceRefs(refs?: unknown): EvidenceRef[] | undefined {
  if (!Array.isArray(refs)) return undefined;
  const cleaned: EvidenceRef[] = [];
  for (const r of refs) {
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    const momentId = typeof obj.momentId === 'string' ? obj.momentId.trim() : '';
    if (!momentId) continue;
    const delivery =
      obj.delivery === 'excerpt_included' ||
      obj.delivery === 'file_attached' ||
      obj.delivery === 'reference_only'
        ? obj.delivery
        : 'reference_only';
    cleaned.push({
      momentId,
      delivery,
      ...(typeof obj.title === 'string' && obj.title.trim() ? { title: obj.title.trim() } : {}),
      ...(typeof obj.note === 'string' && obj.note.trim() ? { note: obj.note.trim() } : {}),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Node file-backed MemoryStore rooted at process.env.ARA_MEMORY_DIR
 * (defaulting to ~/.ara-memory via path.join(os.homedir(), '.ara-memory')).
 * Serializes per-context mutations in-process, reads fresh from disk, validates
 * JSONL strictly, writes atomically via sibling .tmp + rename, and treats
 * decisions.jsonl as the canonical history from which current.md is derived.
 */
export class FileStorageAdapter implements MemoryStore {
  public readonly rootDir: string;
  private readonly writeLocks = new Map<string, Promise<unknown>>();

  constructor(rootDir?: string) {
    this.rootDir = rootDir ? path.resolve(rootDir) : getDefaultMemoryDir();
  }

  private async withContextLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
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

  public getContextPaths(slug: string): ContextPaths {
    if (!isSafeSlug(slug)) {
      throw new Error(`Invalid context slug: "${slug}"`);
    }
    const dir = path.join(this.rootDir, slug);
    return {
      dir,
      contextJson: path.join(dir, 'context.json'),
      decisionsJsonl: path.join(dir, 'decisions.jsonl'),
      pendingJsonl: path.join(dir, 'pending.jsonl'),
      receiptsJsonl: path.join(dir, 'receipts.jsonl'),
      currentMd: path.join(dir, 'current.md'),
    };
  }

  private async resolveContext(
    idOrSlug: string,
  ): Promise<{ context: Context; paths: ContextPaths } | null> {
    const needle = idOrSlug.trim();
    if (!needle) return null;

    if (isSafeSlug(needle)) {
      const directPaths = this.getContextPaths(needle);
      const raw = await readTextIfExists(directPaths.contextJson);
      if (raw) {
        return { context: JSON.parse(raw) as Context, paths: directPaths };
      }
    }

    const contexts = await this.listContexts();
    const match = contexts.find((c) => c.id === needle || c.slug === needle);
    if (!match) return null;
    return { context: match, paths: this.getContextPaths(match.slug) };
  }

  private async writeCurrentBundle(
    context: Context,
    entries: LedgerEntry[],
    paths: ContextPaths,
  ): Promise<string> {
    const compiled = compileBundle(context, entries, 'quick');
    await atomicWriteFile(paths.currentMd, `${compiled.markdown}\n`);
    return compiled.markdown;
  }

  async listContexts(): Promise<Context[]> {
    let dirEntries: Dirent[];
    try {
      dirEntries = await fs.readdir(this.rootDir, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return [];
      }
      throw err;
    }

    const contexts: Context[] = [];
    for (const entry of dirEntries) {
      if (!entry.isDirectory()) continue;
      const contextJsonPath = path.join(this.rootDir, entry.name, 'context.json');
      const raw = await readTextIfExists(contextJsonPath);
      if (!raw) continue;
      try {
        contexts.push(JSON.parse(raw) as Context);
      } catch {
        // Skip unreadable metadata directories rather than crashing list
      }
    }

    return contexts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getContext(contextId: string): Promise<Context | null> {
    const resolved = await this.resolveContext(contextId);
    return resolved?.context ?? null;
  }

  async createContext(name: string, slug?: string, objective?: string): Promise<Context> {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Context name is required.');
    }

    await fs.mkdir(this.rootDir, { recursive: true });
    const existing = await this.listContexts();
    const baseSlug = slugify(slug || trimmed);
    let finalSlug = baseSlug;
    let suffix = 2;
    while (existing.some((c) => c.slug === finalSlug)) {
      finalSlug = `${baseSlug}-${suffix++}`;
    }

    const now = new Date().toISOString();
    const context: Context = {
      id: randomUUID(),
      name: trimmed,
      slug: finalSlug,
      revision: 0,
      ...(objective?.trim() ? { objective: objective.trim() } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const paths = this.getContextPaths(finalSlug);
    await fs.mkdir(paths.dir, { recursive: true });
    await atomicWriteFile(paths.contextJson, `${JSON.stringify(context, null, 2)}\n`);
    await atomicWriteFile(paths.decisionsJsonl, '');
    await atomicWriteFile(paths.pendingJsonl, '');
    await atomicWriteFile(paths.receiptsJsonl, '');
    await this.writeCurrentBundle(context, [], paths);
    return context;
  }

  async updateContextObjective(contextId: string, objective?: string): Promise<Context> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) throw new Error(`Context not found: ${contextId}`);
    return this.withContextLock(resolved.context.slug, async () => {
      const fresh = await this.resolveContext(resolved.context.slug);
      if (!fresh) throw new Error(`Context not found: ${contextId}`);
      const updated: Context = {
        ...fresh.context,
        objective: objective?.trim() || undefined,
        updatedAt: new Date().toISOString(),
      };
      if (!updated.objective) delete updated.objective;
      await atomicWriteFile(fresh.paths.contextJson, `${JSON.stringify(updated, null, 2)}\n`);
      return updated;
    });
  }

  async deleteContext(contextId: string): Promise<void> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) return;
    await fs.rm(resolved.paths.dir, { recursive: true, force: true });
  }

  async getEntries(contextId: string): Promise<LedgerEntry[]> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) {
      throw new Error(`Context not found: ${contextId}`);
    }
    const raw = await readTextIfExists(resolved.paths.decisionsJsonl);
    return parseJsonlStrict<LedgerEntry>(raw, resolved.paths.decisionsJsonl);
  }

  async getEvidenceById(contextId: string, entryId: string): Promise<LedgerEntry | null> {
    const entries = await this.getEntries(contextId);
    const needle = entryId.trim().toUpperCase();
    const match = entries.find((e) => e.id.toUpperCase() === needle);
    if (!match || match.withdrawn) return null;
    if (match.disclosure === 'private') return null;
    return match;
  }

  async getCurrentMarkdown(contextId: string): Promise<string> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) {
      throw new Error(`Context not found: ${contextId}`);
    }
    const existing = await readTextIfExists(resolved.paths.currentMd);
    const expectedMarker = `Revision: ${resolved.context.revision}`;
    if (existing !== null && existing.includes(expectedMarker)) {
      return existing.trimEnd();
    }
    const entries = await this.getEntries(resolved.context.slug);
    return this.writeCurrentBundle(resolved.context, entries, resolved.paths);
  }

  async appendEntries(
    contextId: string,
    inputs: NewEntryInput[],
    options?: { expectedRevision?: number },
  ): Promise<{ context: Context; appended: LedgerEntry[]; entries: LedgerEntry[] }> {
    const initial = await this.resolveContext(contextId);
    if (!initial) {
      throw new Error(`Context not found: ${contextId}`);
    }

    return this.withContextLock(initial.context.slug, async () => {
      const resolved = await this.resolveContext(initial.context.slug);
      if (!resolved) throw new Error(`Context not found: ${contextId}`);

      if (
        options?.expectedRevision !== undefined &&
        resolved.context.revision !== options.expectedRevision
      ) {
        throw new Error(
          `Revision conflict: expected REV ${options.expectedRevision}, but context is at REV ${resolved.context.revision}. Refresh and review before committing.`,
        );
      }

      const existing = parseJsonlStrict<LedgerEntry>(
        await readTextIfExists(resolved.paths.decisionsJsonl),
        resolved.paths.decisionsJsonl,
      );
      if (inputs.length === 0) {
        return { context: resolved.context, appended: [], entries: existing };
      }

      const nextRevision = resolved.context.revision + 1;
      const now = new Date().toISOString();
      const working = [...existing];
      const appended: LedgerEntry[] = [];

      for (const input of inputs) {
        const text = input.text.trim();
        if (!text) {
          throw new Error('Ledger entry text cannot be empty.');
        }
        if (input.state === 'rejected' && !input.reason?.trim()) {
          throw new Error('Rejected entries require a reason.');
        }

        const momentIds = sanitizeMomentIds(input.momentIds);
        const evidenceRefs = sanitizeEvidenceRefs(input.evidenceRefs);

        const entry: LedgerEntry = {
          id: getNextEntryId(working, input.state),
          contextId: resolved.context.id,
          state: input.state,
          text,
          ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
          ...(input.evidenceQuote?.trim() ? { evidenceQuote: input.evidenceQuote.trim() } : {}),
          ...(input.state === 'evidence'
            ? { delivery: input.delivery ?? 'reference_only' }
            : {}),
          ...(input.supersedes?.trim()
            ? { supersedes: input.supersedes.trim().toUpperCase() }
            : {}),
          ...(input.cold !== undefined ? { cold: input.cold } : {}),
          ...(input.required ? { required: true } : {}),
          ...(input.decisionKey?.trim()
            ? { decisionKey: normalizeDecisionKey(input.decisionKey) }
            : {}),
          ...(input.structuredValue?.trim()
            ? { structuredValue: input.structuredValue.trim() }
            : {}),
          origin: input.origin ?? 'user',
          ...(input.sourceRef?.trim() ? { sourceRef: input.sourceRef.trim() } : {}),
          approvedAt: input.approvedAt ?? now,
          ...(input.excerptVerified !== undefined ? { excerptVerified: input.excerptVerified } : {}),
          ...(input.disclosure ? { disclosure: input.disclosure } : {}),
          ...(momentIds ? { momentIds } : {}),
          ...(evidenceRefs ? { evidenceRefs } : {}),
          createdAt: now,
          revision: nextRevision,
        };

        working.push(entry);
        appended.push(entry);
      }

      const updatedContext: Context = {
        ...resolved.context,
        revision: nextRevision,
        updatedAt: now,
      };

      await atomicWriteFile(resolved.paths.decisionsJsonl, serializeJsonl(working));
      await atomicWriteFile(
        resolved.paths.contextJson,
        `${JSON.stringify(updatedContext, null, 2)}\n`,
      );
      await this.writeCurrentBundle(updatedContext, working, resolved.paths);

      return { context: updatedContext, appended, entries: working };
    });
  }

  async withdrawEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }> {
    const initial = await this.resolveContext(contextId);
    if (!initial) {
      throw new Error(`Context not found: ${contextId}`);
    }

    return this.withContextLock(initial.context.slug, async () => {
      const resolved = await this.resolveContext(initial.context.slug);
      if (!resolved) throw new Error(`Context not found: ${contextId}`);

      const normalizedId = entryId.trim().toUpperCase();
      const existing = parseJsonlStrict<LedgerEntry>(
        await readTextIfExists(resolved.paths.decisionsJsonl),
        resolved.paths.decisionsJsonl,
      );
      const idx = existing.findIndex((e) => e.id.toUpperCase() === normalizedId);
      if (idx === -1) {
        throw new Error(`Entry not found: ${entryId}`);
      }
      if (existing[idx].withdrawn) {
        return { context: resolved.context, entries: existing };
      }

      const now = new Date().toISOString();
      const nextRevision = resolved.context.revision + 1;
      const updatedEntries = existing.map((entry, i) =>
        i === idx
          ? {
              ...entry,
              withdrawn: true,
              withdrawnAt: now,
              revision: nextRevision,
            }
          : entry,
      );

      const updatedContext: Context = {
        ...resolved.context,
        revision: nextRevision,
        updatedAt: now,
      };

      await atomicWriteFile(resolved.paths.decisionsJsonl, serializeJsonl(updatedEntries));
      await atomicWriteFile(
        resolved.paths.contextJson,
        `${JSON.stringify(updatedContext, null, 2)}\n`,
      );
      await this.writeCurrentBundle(updatedContext, updatedEntries, resolved.paths);

      return { context: updatedContext, entries: updatedEntries };
    });
  }

  async reinstateEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }> {
    const initial = await this.resolveContext(contextId);
    if (!initial) {
      throw new Error(`Context not found: ${contextId}`);
    }

    return this.withContextLock(initial.context.slug, async () => {
      const resolved = await this.resolveContext(initial.context.slug);
      if (!resolved) throw new Error(`Context not found: ${contextId}`);

      const normalizedId = entryId.trim().toUpperCase();
      const existing = parseJsonlStrict<LedgerEntry>(
        await readTextIfExists(resolved.paths.decisionsJsonl),
        resolved.paths.decisionsJsonl,
      );
      const idx = existing.findIndex((e) => e.id.toUpperCase() === normalizedId);
      if (idx === -1) {
        throw new Error(`Entry not found: ${entryId}`);
      }
      if (!existing[idx].withdrawn) {
        return { context: resolved.context, entries: existing };
      }

      const now = new Date().toISOString();
      const nextRevision = resolved.context.revision + 1;
      const updatedEntries = existing.map((entry, i) => {
        if (i !== idx) return entry;
        const copy = { ...entry, revision: nextRevision };
        delete copy.withdrawn;
        delete copy.withdrawnAt;
        return copy;
      });

      const updatedContext: Context = {
        ...resolved.context,
        revision: nextRevision,
        updatedAt: now,
      };

      await atomicWriteFile(resolved.paths.decisionsJsonl, serializeJsonl(updatedEntries));
      await atomicWriteFile(
        resolved.paths.contextJson,
        `${JSON.stringify(updatedContext, null, 2)}\n`,
      );
      await this.writeCurrentBundle(updatedContext, updatedEntries, resolved.paths);

      return { context: updatedContext, entries: updatedEntries };
    });
  }

  async getPending(contextId: string): Promise<PendingUpdateRecord[]> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) {
      throw new Error(`Context not found: ${contextId}`);
    }
    return parseJsonlStrict<PendingUpdateRecord>(
      await readTextIfExists(resolved.paths.pendingJsonl),
      resolved.paths.pendingJsonl,
    );
  }

  async stagePending(
    contextId: string,
    items: Array<NewEntryInput & { basedOnRevision?: number }>,
    source = 'mcp',
  ): Promise<StagePendingResult> {
    const initial = await this.resolveContext(contextId);
    if (!initial) {
      throw new Error(`Context not found: ${contextId}`);
    }

    return this.withContextLock(initial.context.slug, async () => {
      const resolved = await this.resolveContext(initial.context.slug);
      if (!resolved) throw new Error(`Context not found: ${contextId}`);

      const existingPending = parseJsonlStrict<PendingUpdateRecord>(
        await readTextIfExists(resolved.paths.pendingJsonl),
        resolved.paths.pendingJsonl,
      );
      const existingEntries = parseJsonlStrict<LedgerEntry>(
        await readTextIfExists(resolved.paths.decisionsJsonl),
        resolved.paths.decisionsJsonl,
      );
      const activeEntries = getActiveEntries(existingEntries, true);

      const knownFingerprints = new Set<string>();
      for (const p of existingPending) {
        knownFingerprints.add(p.fingerprint || computeProposalFingerprint(p));
      }
      for (const e of activeEntries) {
        knownFingerprints.add(computeProposalFingerprint(e));
      }

      const now = new Date().toISOString();
      const staged: PendingUpdateRecord[] = [];
      let duplicatesSkipped = 0;

      for (const item of items) {
        const text = item.text.trim();
        if (!text) continue;
        const fp = computeProposalFingerprint({
          state: item.state,
          text,
          decisionKey: item.decisionKey,
          supersedes: item.supersedes,
          structuredValue: item.structuredValue,
        });
        if (knownFingerprints.has(fp)) {
          duplicatesSkipped++;
          continue;
        }
        knownFingerprints.add(fp);

        const momentIds = sanitizeMomentIds(item.momentIds);
        const evidenceRefs = sanitizeEvidenceRefs(item.evidenceRefs);

        staged.push({
          pendingId: `P${randomUUID().slice(0, 8).toUpperCase()}`,
          fingerprint: fp,
          state: item.state,
          text,
          ...(item.reason?.trim() ? { reason: item.reason.trim() } : {}),
          ...(item.evidenceQuote?.trim() ? { evidenceQuote: item.evidenceQuote.trim() } : {}),
          ...(item.state === 'evidence' ? { delivery: item.delivery ?? 'reference_only' } : {}),
          ...(item.supersedes?.trim() ? { supersedes: item.supersedes.trim().toUpperCase() } : {}),
          ...(item.cold !== undefined ? { cold: item.cold } : {}),
          ...(item.required ? { required: true } : {}),
          ...(item.decisionKey?.trim()
            ? { decisionKey: normalizeDecisionKey(item.decisionKey) }
            : {}),
          ...(item.structuredValue?.trim()
            ? { structuredValue: item.structuredValue.trim() }
            : {}),
          origin: item.origin ?? 'ai_proposal_approved',
          ...(item.sourceRef?.trim() ? { sourceRef: item.sourceRef.trim() } : {}),
          excerptVerified: item.excerptVerified ?? false,
          ...(item.disclosure ? { disclosure: item.disclosure } : {}),
          ...(momentIds ? { momentIds } : {}),
          ...(evidenceRefs ? { evidenceRefs } : {}),
          basedOnRevision: item.basedOnRevision ?? resolved.context.revision,
          stagedAt: now,
          source,
        });
      }

      const combined = [...existingPending, ...staged];
      if (staged.length > 0) {
        await atomicWriteFile(resolved.paths.pendingJsonl, serializeJsonl(combined));
      }
      return { staged, duplicatesSkipped, pending: combined };
    });
  }

  async rejectPending(
    contextId: string,
    pendingIds: string[],
  ): Promise<{ remainingPending: PendingUpdateRecord[]; rejectedCount: number }> {
    const initial = await this.resolveContext(contextId);
    if (!initial) throw new Error(`Context not found: ${contextId}`);

    return this.withContextLock(initial.context.slug, async () => {
      const resolved = await this.resolveContext(initial.context.slug);
      if (!resolved) throw new Error(`Context not found: ${contextId}`);

      const allPending = parseJsonlStrict<PendingUpdateRecord>(
        await readTextIfExists(resolved.paths.pendingJsonl),
        resolved.paths.pendingJsonl,
      );
      const dropSet = new Set(pendingIds.map((id) => id.trim().toUpperCase()));
      const remaining = allPending.filter((p) => !dropSet.has(p.pendingId.toUpperCase()));
      const rejectedCount = allPending.length - remaining.length;

      await atomicWriteFile(resolved.paths.pendingJsonl, serializeJsonl(remaining));
      return { remainingPending: remaining, rejectedCount };
    });
  }

  async clearPending(contextId: string): Promise<void> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) {
      throw new Error(`Context not found: ${contextId}`);
    }
    await atomicWriteFile(resolved.paths.pendingJsonl, '');
  }

  async commitPending(
    contextId: string,
    pendingIds?: string[],
    options?: { expectedRevision?: number },
  ): Promise<{
    context: Context;
    appended: LedgerEntry[];
    remainingPending: PendingUpdateRecord[];
  }> {
    const initial = await this.resolveContext(contextId);
    if (!initial) {
      throw new Error(`Context not found: ${contextId}`);
    }

    return this.withContextLock(initial.context.slug, async () => {
      const resolved = await this.resolveContext(initial.context.slug);
      if (!resolved) throw new Error(`Context not found: ${contextId}`);

      if (
        options?.expectedRevision !== undefined &&
        resolved.context.revision !== options.expectedRevision
      ) {
        throw new Error(
          `Revision conflict: expected REV ${options.expectedRevision}, but context is at REV ${resolved.context.revision}. Refresh and review before committing.`,
        );
      }

      const allPending = parseJsonlStrict<PendingUpdateRecord>(
        await readTextIfExists(resolved.paths.pendingJsonl),
        resolved.paths.pendingJsonl,
      );
      const filterSet = pendingIds
        ? new Set(pendingIds.map((id) => id.trim().toUpperCase()))
        : null;

      const toCommit = filterSet
        ? allPending.filter((p) => filterSet.has(p.pendingId.toUpperCase()))
        : allPending;
      const remaining = filterSet
        ? allPending.filter((p) => !filterSet.has(p.pendingId.toUpperCase()))
        : [];

      if (toCommit.length === 0) {
        return { context: resolved.context, appended: [], remainingPending: remaining };
      }

      const existing = parseJsonlStrict<LedgerEntry>(
        await readTextIfExists(resolved.paths.decisionsJsonl),
        resolved.paths.decisionsJsonl,
      );
      const nextRevision = resolved.context.revision + 1;
      const now = new Date().toISOString();
      const working = [...existing];
      const appended: LedgerEntry[] = [];

      for (const p of toCommit) {
        if (p.state === 'rejected' && !p.reason?.trim()) {
          throw new Error(`Pending rejected item ${p.pendingId} is missing a mandatory reason.`);
        }
        const entry: LedgerEntry = {
          id: getNextEntryId(working, p.state),
          contextId: resolved.context.id,
          state: p.state,
          text: p.text.trim(),
          ...(p.reason?.trim() ? { reason: p.reason.trim() } : {}),
          ...(p.evidenceQuote?.trim() ? { evidenceQuote: p.evidenceQuote.trim() } : {}),
          ...(p.state === 'evidence' ? { delivery: p.delivery ?? 'reference_only' } : {}),
          ...(p.supersedes?.trim() ? { supersedes: p.supersedes.trim().toUpperCase() } : {}),
          ...(p.cold !== undefined ? { cold: p.cold } : {}),
          ...(p.required ? { required: true } : {}),
          ...(p.decisionKey?.trim()
            ? { decisionKey: normalizeDecisionKey(p.decisionKey) }
            : {}),
          ...(p.structuredValue?.trim() ? { structuredValue: p.structuredValue.trim() } : {}),
          origin: p.origin ?? 'ai_proposal_approved',
          ...(p.sourceRef?.trim() ? { sourceRef: p.sourceRef.trim() } : {}),
          approvedAt: now,
          excerptVerified: p.excerptVerified ?? false,
          ...(p.disclosure ? { disclosure: p.disclosure } : {}),
          ...(p.momentIds?.length ? { momentIds: p.momentIds } : {}),
          ...(p.evidenceRefs?.length ? { evidenceRefs: p.evidenceRefs } : {}),
          createdAt: now,
          revision: nextRevision,
        };
        working.push(entry);
        appended.push(entry);
      }

      const updatedContext: Context = {
        ...resolved.context,
        revision: nextRevision,
        updatedAt: now,
      };

      await atomicWriteFile(resolved.paths.decisionsJsonl, serializeJsonl(working));
      await atomicWriteFile(
        resolved.paths.contextJson,
        `${JSON.stringify(updatedContext, null, 2)}\n`,
      );
      await atomicWriteFile(resolved.paths.pendingJsonl, serializeJsonl(remaining));
      await this.writeCurrentBundle(updatedContext, working, resolved.paths);

      return {
        context: updatedContext,
        appended,
        remainingPending: remaining,
      };
    });
  }

  async recordDeliveryReceipt(
    contextId: string,
    receipt: Omit<DeliveryReceipt, 'id' | 'timestamp' | 'contextSlug'>,
  ): Promise<DeliveryReceipt> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) throw new Error(`Context not found: ${contextId}`);

    const record: DeliveryReceipt = {
      id: `RCP-${randomUUID().slice(0, 8).toUpperCase()}`,
      contextSlug: resolved.context.slug,
      ...receipt,
      timestamp: new Date().toISOString(),
    };

    const existing = parseJsonlStrict<DeliveryReceipt>(
      await readTextIfExists(resolved.paths.receiptsJsonl),
      resolved.paths.receiptsJsonl,
    );
    const updated = [...existing, record].slice(-500);
    await atomicWriteFile(resolved.paths.receiptsJsonl, serializeJsonl(updated));
    return record;
  }

  async getDeliveryReceipts(contextId: string, limit = 25): Promise<DeliveryReceipt[]> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) throw new Error(`Context not found: ${contextId}`);
    const all = parseJsonlStrict<DeliveryReceipt>(
      await readTextIfExists(resolved.paths.receiptsJsonl),
      resolved.paths.receiptsJsonl,
    );
    return all.slice(-limit).reverse();
  }

  async exportJsonl(contextId: string): Promise<string> {
    const resolved = await this.resolveContext(contextId);
    if (!resolved) {
      throw new Error(`Context not found: ${contextId}`);
    }
    const entries = await this.getEntries(resolved.context.slug);
    const lines = [
      JSON.stringify({ type: 'context', ...resolved.context }),
      ...entries.map((entry) => JSON.stringify({ type: 'entry', ...entry })),
    ];
    return `${lines.join('\n')}\n`;
  }

  async importJsonl(jsonlText: string): Promise<ContextSnapshot> {
    const lines = jsonlText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      throw new Error('JSONL file is empty.');
    }

    let importedCtx: Partial<Context> | null = null;
    const importedEntries: LedgerEntry[] = [];

    for (let i = 0; i < lines.length; i++) {
      const obj = JSON.parse(lines[i]) as Record<string, unknown>;
      if (obj.type === 'context' || (!obj.type && typeof obj.slug === 'string' && !obj.state)) {
        importedCtx = {
          name: typeof obj.name === 'string' ? obj.name : 'Imported Context',
          slug: typeof obj.slug === 'string' ? obj.slug : undefined,
          revision: typeof obj.revision === 'number' ? obj.revision : undefined,
          objective: typeof obj.objective === 'string' ? obj.objective : undefined,
          createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : undefined,
        };
      } else if (
        obj.state === 'confirmed' ||
        obj.state === 'rejected' ||
        obj.state === 'exploring' ||
        obj.state === 'evidence'
      ) {
        const momentIds = sanitizeMomentIds(obj.momentIds);
        const evidenceRefs = sanitizeEvidenceRefs(obj.evidenceRefs);
        importedEntries.push({
          id: typeof obj.id === 'string' ? obj.id : '',
          contextId: '',
          state: obj.state,
          text: typeof obj.text === 'string' ? obj.text : '',
          ...(typeof obj.reason === 'string' ? { reason: obj.reason } : {}),
          ...(typeof obj.evidenceQuote === 'string'
            ? { evidenceQuote: obj.evidenceQuote }
            : {}),
          ...(obj.delivery === 'excerpt_included' ||
          obj.delivery === 'file_attached' ||
          obj.delivery === 'reference_only'
            ? { delivery: obj.delivery }
            : {}),
          ...(typeof obj.supersedes === 'string' ? { supersedes: obj.supersedes } : {}),
          ...(typeof obj.cold === 'boolean' ? { cold: obj.cold } : {}),
          ...(obj.required === true ? { required: true } : {}),
          ...(typeof obj.decisionKey === 'string' ? { decisionKey: obj.decisionKey } : {}),
          ...(typeof obj.structuredValue === 'string'
            ? { structuredValue: obj.structuredValue }
            : {}),
          origin:
            obj.origin === 'user' ||
            obj.origin === 'ai_proposal_approved' ||
            obj.origin === 'imported'
              ? obj.origin
              : 'imported',
          ...(typeof obj.sourceRef === 'string' ? { sourceRef: obj.sourceRef } : {}),
          ...(typeof obj.approvedAt === 'string' ? { approvedAt: obj.approvedAt } : {}),
          ...(typeof obj.excerptVerified === 'boolean'
            ? { excerptVerified: obj.excerptVerified }
            : {}),
          ...(obj.disclosure === 'private' ||
          obj.disclosure === 'bundle_eligible' ||
          obj.disclosure === 'evidence_on_request'
            ? { disclosure: obj.disclosure }
            : {}),
          ...(obj.withdrawn === true ? { withdrawn: true } : {}),
          ...(typeof obj.withdrawnAt === 'string' ? { withdrawnAt: obj.withdrawnAt } : {}),
          ...(momentIds ? { momentIds } : {}),
          ...(evidenceRefs ? { evidenceRefs } : {}),
          createdAt:
            typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
          revision: typeof obj.revision === 'number' ? obj.revision : 1,
        });
      }
    }

    const created = await this.createContext(
      importedCtx?.name || 'Imported Context',
      importedCtx?.slug,
      importedCtx?.objective,
    );
    const paths = this.getContextPaths(created.slug);

    const normalized: LedgerEntry[] = [];
    let maxRev = 0;
    for (const entry of importedEntries) {
      if (!entry.text.trim()) continue;
      if (entry.revision > maxRev) maxRev = entry.revision;
      normalized.push({
        ...entry,
        id: entry.id || getNextEntryId(normalized, entry.state),
        contextId: created.id,
      });
    }

    const finalContext: Context = {
      ...created,
      revision: Math.max(importedCtx?.revision ?? 0, maxRev, normalized.length > 0 ? 1 : 0),
      createdAt: importedCtx?.createdAt ?? created.createdAt,
      updatedAt: new Date().toISOString(),
    };

    await atomicWriteFile(paths.decisionsJsonl, serializeJsonl(normalized));
    await atomicWriteFile(paths.contextJson, `${JSON.stringify(finalContext, null, 2)}\n`);
    await this.writeCurrentBundle(finalContext, normalized, paths);

    return { context: finalContext, entries: normalized };
  }
}

export const fileStore = new FileStorageAdapter();
