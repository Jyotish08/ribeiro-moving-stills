import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileStorageAdapter } from '../../../mcp/fileStore';

describe('FileStorageAdapter', () => {
  let tmpDir: string;
  let store: FileStorageAdapter;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ara-memory-test-'));
    store = new FileStorageAdapter(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('creates context directory layout atomically with all v0.3.0 files', async () => {
    const ctx = await store.createContext('Payments Architecture');
    expect(ctx.slug).toBe('payments-architecture');
    expect(ctx.revision).toBe(0);

    const paths = store.getContextPaths(ctx.slug);
    const files = await fs.readdir(paths.dir);
    expect(files.sort()).toEqual([
      'context.json',
      'current.md',
      'decisions.jsonl',
      'pending.jsonl',
      'receipts.jsonl',
    ]);
  });

  it('appends entries with optional Moment refs, enforces rejection reason, and excludes superseded IDs', async () => {
    const ctx = await store.createContext('ARA Engine', 'ara-engine');

    await expect(
      store.appendEntries(ctx.slug, [{ state: 'rejected', text: 'No reason given' }]),
    ).rejects.toThrow('reason');

    await store.appendEntries(ctx.slug, [
      { state: 'confirmed', text: 'Use IndexedDB in v1.' },
      { state: 'rejected', text: 'Use backend DB.', reason: 'Must stay local.' },
    ]);

    const secondReader = new FileStorageAdapter(tmpDir);
    await secondReader.appendEntries(ctx.slug, [
      {
        state: 'confirmed',
        text: 'Use local file store.',
        supersedes: 'D01',
        momentIds: ['static-bloom'],
        evidenceRefs: [{ momentId: 'static-bloom', title: 'Static Bloom', delivery: 'reference_only' }],
      },
    ]);

    const md = await store.getCurrentMarkdown(ctx.slug);
    expect(md).not.toContain('[D01]');
    expect(md).toContain('[D02] [moments:static-bloom] Use local file store.');
    expect(md).toContain('[R01] Use backend DB. — Reason: Must stay local.');
  });

  it('stages pending.jsonl updates, commits selected items, and supports withdraw/reinstate', async () => {
    const ctx = await store.createContext('MCP Flow', 'mcp-flow');
    const { staged } = await store.stagePending(ctx.slug, [
      { state: 'confirmed', text: 'Keep zero external LLM API calls.' },
      { state: 'exploring', text: 'Evaluate Cursor MCP UX.' },
    ]);
    expect(staged).toHaveLength(2);

    const commitRes = await store.commitPending(ctx.slug, [staged[0].pendingId]);
    expect(commitRes.appended).toHaveLength(1);
    expect(commitRes.remainingPending).toHaveLength(1);

    const withdrawn = await store.withdrawEntry(ctx.slug, 'D01');
    expect(withdrawn.entries[0].withdrawn).toBe(true);
    expect(await store.getCurrentMarkdown(ctx.slug)).not.toContain('Keep zero external LLM API calls.');

    const reinstated = await store.reinstateEntry(ctx.slug, 'D01');
    expect(reinstated.entries[0].withdrawn).toBeUndefined();
    expect(await store.getCurrentMarkdown(ctx.slug)).toContain('Keep zero external LLM API calls.');
  });
});
