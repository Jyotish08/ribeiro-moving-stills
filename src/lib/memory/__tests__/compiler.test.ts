import { describe, it, expect } from 'vitest';
import {
  compileBundle,
  compileDelta,
  estimateTokens,
  HANDOFF_TOKEN_LIMIT,
  QUICK_TOKEN_LIMIT,
  WORKING_TOKEN_LIMIT,
} from '../compiler';
import { Context, LedgerEntry } from '../types';

const baseContext: Context = {
  id: 'ctx-1',
  name: 'ARA Engine',
  slug: 'ara-engine',
  revision: 4,
  objective: 'Ship unified ARA website + MCP memory engine.',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T01:00:00.000Z',
};

function makeEntry(
  overrides: Partial<LedgerEntry> & Pick<LedgerEntry, 'id' | 'state' | 'text'>,
): LedgerEntry {
  return {
    contextId: baseContext.id,
    createdAt: '2026-01-01T00:00:00.000Z',
    revision: 1,
    ...overrides,
  };
}

describe('compileBundle', () => {
  it('excludes superseded entries from current.md while preserving them in ledger', () => {
    const ledger: LedgerEntry[] = [
      makeEntry({ id: 'D01', state: 'confirmed', text: 'Use IndexedDB for storage in v1.' }),
      makeEntry({
        id: 'D02',
        state: 'confirmed',
        text: 'Use local file store behind an async interface in v1.',
        supersedes: 'D01',
        momentIds: ['static-bloom'],
        revision: 2,
      }),
      makeEntry({
        id: 'R01',
        state: 'rejected',
        text: 'Add a backend server.',
        reason: 'Must stay 100% local.',
      }),
    ];

    const bundle = compileBundle(baseContext, ledger, 'quick');

    expect(ledger).toHaveLength(3);
    expect(bundle.supersededCount).toBe(1);
    expect(bundle.markdown).not.toContain('[D01]');
    expect(bundle.markdown).toContain('Use local file store behind an async interface in v1.');
    expect(bundle.markdown).toContain('moments:static-bloom');
    expect(bundle.markdown).toContain('[R01] Add a backend server. — Reason: Must stay 100% local.');
  });

  it('supports quick (750), handoff (1200), and working (1800) bundle modes', () => {
    const ledger: LedgerEntry[] = [];
    for (let i = 1; i <= 10; i++) {
      ledger.push(
        makeEntry({
          id: `D${String(i).padStart(2, '0')}`,
          state: 'confirmed',
          text: `Confirmed architectural constraint number ${i} with concrete details.`,
        }),
      );
    }
    ledger.push(
      makeEntry({
        id: 'Q01',
        state: 'exploring',
        text: 'Cold history question kept for working mode.',
        cold: true,
      }),
    );

    const quick = compileBundle(baseContext, ledger, 'quick');
    expect(quick.maxTokens).toBe(QUICK_TOKEN_LIMIT);
    expect(quick.tokens).toBeLessThanOrEqual(QUICK_TOKEN_LIMIT);
    expect(quick.markdown).not.toContain('[Q01]');

    const handoff = compileBundle(baseContext, ledger, 'handoff');
    expect(handoff.maxTokens).toBe(HANDOFF_TOKEN_LIMIT);
    expect(handoff.markdown).toContain('# WORKING HANDOFF');
    expect(handoff.markdown).toContain('Ship unified ARA website + MCP memory engine.');

    const working = compileBundle(baseContext, ledger, 'working');
    expect(working.maxTokens).toBe(WORKING_TOKEN_LIMIT);
    expect(working.includedEntries).toHaveLength(11);
    expect(working.markdown).toContain('[Q01]');
  });

  it('compiles compact revision-aware deltas', () => {
    const ledger: LedgerEntry[] = [
      makeEntry({ id: 'D01', state: 'confirmed', text: 'Initial rule.', revision: 1 }),
      makeEntry({ id: 'D02', state: 'confirmed', text: 'New rule added later.', revision: 3 }),
    ];
    const delta = compileDelta(baseContext, ledger, 2);
    expect(delta.isFallbackFull).toBe(false);
    expect(delta.added).toHaveLength(1);
    expect(delta.markdown).toContain('[D02]');
    expect(delta.markdown).not.toContain('[D01]');
  });

  it('estimates tokens deterministically as Math.ceil(length / 4)', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });
});
