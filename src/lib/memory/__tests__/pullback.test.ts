import { describe, it, expect } from 'vitest';
import {
  classifyDiffItems,
  generateUpdatePrompt,
  jaccardSimilarity,
  normalizeTokens,
  parseAIUpdate,
} from '../pullback';
import { Context, LedgerEntry } from '../types';

const ctx: Context = {
  id: 'ctx-1',
  name: 'ARA Engine',
  slug: 'ara-engine',
  revision: 4,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T01:00:00.000Z',
};

const activeEntries: LedgerEntry[] = [
  {
    id: 'D01',
    contextId: ctx.id,
    state: 'confirmed',
    text: 'Isolate all persistence inside storage module with localStorage adapter',
    createdAt: '2026-01-01T00:00:00.000Z',
    revision: 1,
  },
  {
    id: 'R01',
    contextId: ctx.id,
    state: 'rejected',
    text: 'Use external LLM API calls for compilation',
    reason: 'Must stay deterministic and zero-backend',
    createdAt: '2026-01-01T00:00:00.000Z',
    revision: 2,
  },
];

describe('pullback parser & diff classifier', () => {
  it('generates an update prompt containing slug, revision, and active IDs', () => {
    const prompt = generateUpdatePrompt(ctx, activeEntries);
    expect(prompt).toContain('"context": "ara-engine"');
    expect(prompt).toContain('"baseRevision": 4');
    expect(prompt).toContain('[D01]');
  });

  it('strips code fences and flags revision mismatch', () => {
    const raw = `Here is JSON:\n\`\`\`json\n{"context":"ara-engine","baseRevision":2,"updates":[{"state":"confirmed","text":"Ship minimal deps."}]}\n\`\`\``;
    const parsed = parseAIUpdate(raw, ctx);
    expect(parsed.usedFallback).toBe(false);
    expect(parsed.revisionMismatch).toBe(true);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].state).toBe('confirmed');
  });

  it('falls back gracefully on plain bullet lists', () => {
    const raw = `- Confirmed: Keep dark mode minimal\n- Rejected: Add heavy DB — Reason: Stay local\n- Explore keyboard shortcuts?`;
    const parsed = parseAIUpdate(raw, ctx);
    expect(parsed.usedFallback).toBe(true);
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[1].reason).toBe('Stay local');
  });

  it('classifies ADD, SUPERSEDE, DUPLICATE, and CONFLICT buckets', () => {
    const classified = classifyDiffItems(
      [
        {
          tempId: '1',
          selected: true,
          state: 'exploring',
          text: 'Test workflow across Gemini and ChatGPT for 5 sessions.',
        },
        {
          tempId: '2',
          selected: true,
          state: 'confirmed',
          text: 'Isolate persistence inside storage module with IndexedDB adapter',
          supersedes: 'D01',
        },
        {
          tempId: '3',
          selected: true,
          state: 'confirmed',
          text: 'Isolate all persistence inside storage module with localStorage adapter',
        },
        {
          tempId: '4',
          selected: true,
          state: 'confirmed',
          text: 'Isolate persistence inside storage module with localStorage adapter',
        },
        {
          tempId: '5',
          selected: true,
          state: 'rejected',
          text: 'Use Redux Toolkit for global state',
        },
      ],
      activeEntries,
    );

    expect(classified[0].bucket).toBe('add');
    expect(classified[1].bucket).toBe('supersede');
    expect(classified[2].bucket).toBe('duplicate');
    expect(classified[3].bucket).toBe('conflict');
    expect(classified[4].bucket).toBe('conflict');
  });

  it('computes normalized token Jaccard similarity', () => {
    const a = normalizeTokens('Use localStorage adapter inside storage module');
    const b = normalizeTokens('localStorage adapter inside storage module');
    expect(jaccardSimilarity(a, b)).toBe(1);
  });
});
