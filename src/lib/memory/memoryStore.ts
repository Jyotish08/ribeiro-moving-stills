import { httpMemoryStore, probeMemoryHealth } from './httpAdapter.js';
import { idbMemoryStore } from './idbAdapter.js';
import type { MemoryHealth, MemoryMode, MemoryStore } from './store.js';

export interface MemoryConnectionState {
  mode: MemoryMode;
  health: MemoryHealth | null;
  checked: boolean;
  store: MemoryStore;
}

/**
 * Probes the local MCP HTTP server and returns the appropriate MemoryStore:
 * - 'live'    -> backed by ~/.ara-memory disk files via /api/memory/*
 * - 'browser' -> backed by IndexedDB fallback when local server is unreachable
 */
export async function detectMemoryConnection(): Promise<MemoryConnectionState> {
  const health = await probeMemoryHealth();
  if (health?.ok) {
    return {
      mode: 'live',
      health,
      checked: true,
      store: httpMemoryStore,
    };
  }
  return {
    mode: 'browser',
    health: null,
    checked: true,
    store: idbMemoryStore,
  };
}

export { httpMemoryStore, idbMemoryStore };
