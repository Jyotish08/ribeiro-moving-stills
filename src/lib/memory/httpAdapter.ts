import type { MemoryHealth, MemoryStore } from './store.js';
import type {
  Context,
  ContextSnapshot,
  DeliveryReceipt,
  LedgerEntry,
  NewEntryInput,
  PendingUpdateRecord,
} from './types.js';

function getApiBase(): string {
  const envBase = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_ARA_MEMORY_API_URL;
  if (envBase?.trim()) return envBase.trim().replace(/\/+$/, '');
  return '/api/memory';
}

function getHealthUrl(): string {
  const envHealth = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_ARA_MEMORY_HEALTH_URL;
  if (envHealth?.trim()) return envHealth.trim();
  const base = getApiBase();
  if (base === '/api/memory') return '/api/memory-health';
  return `${base.replace(/\/api\/memory$/, '')}/health`;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: (T & { error?: string }) | null = null;
  try {
    data = text ? (JSON.parse(text) as T & { error?: string }) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.error || `ARA Memory API request failed (${res.status})`);
  }
  return (data ?? {}) as T;
}

export async function probeMemoryHealth(timeoutMs = 1500): Promise<MemoryHealth | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getHealthUrl(), { signal: controller.signal });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return null;
    const data = (await res.json()) as MemoryHealth;
    if (!data?.ok) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * MemoryStore backed by the local ARA MCP HTTP server (/api/memory/*)
 * so the main website and MCP server share the exact same disk store.
 */
export class HttpMemoryAdapter implements MemoryStore {
  async listContexts(): Promise<Context[]> {
    const data = await apiJson<{ contexts: Context[] }>('/contexts');
    return data.contexts;
  }

  async getContext(contextId: string): Promise<Context | null> {
    const all = await this.listContexts();
    return all.find((c) => c.id === contextId || c.slug === contextId) ?? null;
  }

  async createContext(name: string, slug?: string, objective?: string): Promise<Context> {
    const data = await apiJson<{ context: Context }>('/contexts', {
      method: 'POST',
      body: JSON.stringify({ name, slug, objective }),
    });
    return data.context;
  }

  async updateContextObjective(contextId: string, objective?: string): Promise<Context> {
    const data = await apiJson<{ context: Context }>(
      `/contexts/${encodeURIComponent(contextId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ objective }),
      },
    );
    return data.context;
  }

  async deleteContext(contextId: string): Promise<void> {
    await apiJson(`/contexts/${encodeURIComponent(contextId)}`, { method: 'DELETE' });
  }

  async getEntries(contextId: string): Promise<LedgerEntry[]> {
    const data = await apiJson<{ entries: LedgerEntry[] }>(
      `/contexts/${encodeURIComponent(contextId)}/entries`,
    );
    return data.entries;
  }

  async appendEntries(
    contextId: string,
    inputs: NewEntryInput[],
    options?: { expectedRevision?: number },
  ): Promise<{ context: Context; appended: LedgerEntry[]; entries: LedgerEntry[] }> {
    return apiJson(`/contexts/${encodeURIComponent(contextId)}/entries`, {
      method: 'POST',
      body: JSON.stringify({ inputs, expectedRevision: options?.expectedRevision }),
    });
  }

  async withdrawEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }> {
    return apiJson(
      `/contexts/${encodeURIComponent(contextId)}/entries/${encodeURIComponent(entryId)}/withdraw`,
      { method: 'POST' },
    );
  }

  async reinstateEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }> {
    return apiJson(
      `/contexts/${encodeURIComponent(contextId)}/entries/${encodeURIComponent(entryId)}/reinstate`,
      { method: 'POST' },
    );
  }

  async getPending(contextId: string): Promise<PendingUpdateRecord[]> {
    const data = await apiJson<{ pending: PendingUpdateRecord[] }>(
      `/contexts/${encodeURIComponent(contextId)}/pending`,
    );
    return data.pending;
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
    return apiJson(`/contexts/${encodeURIComponent(contextId)}/pending/commit`, {
      method: 'POST',
      body: JSON.stringify({ pendingIds, expectedRevision: options?.expectedRevision }),
    });
  }

  async rejectPending(
    contextId: string,
    pendingIds: string[],
  ): Promise<{ remainingPending: PendingUpdateRecord[]; rejectedCount: number }> {
    return apiJson(`/contexts/${encodeURIComponent(contextId)}/pending/reject`, {
      method: 'POST',
      body: JSON.stringify({ pendingIds }),
    });
  }

  async getDeliveryReceipts(contextId: string, limit = 25): Promise<DeliveryReceipt[]> {
    const data = await apiJson<{ receipts: DeliveryReceipt[] }>(
      `/contexts/${encodeURIComponent(contextId)}/receipts`,
    );
    return data.receipts.slice(0, limit);
  }

  async exportJsonl(contextId: string): Promise<string> {
    const data = await apiJson<{ jsonl: string }>(
      `/contexts/${encodeURIComponent(contextId)}/export`,
    );
    return data.jsonl;
  }

  async importJsonl(jsonlText: string): Promise<ContextSnapshot> {
    return apiJson<ContextSnapshot>('/import', {
      method: 'POST',
      body: JSON.stringify({ jsonl: jsonlText }),
    });
  }
}

export const httpMemoryStore = new HttpMemoryAdapter();
