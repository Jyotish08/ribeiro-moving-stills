import type {
  Context,
  ContextSnapshot,
  DeliveryReceipt,
  LedgerEntry,
  NewEntryInput,
  PendingUpdateRecord,
} from './types.js';

export type MemoryMode = 'live' | 'browser';

export interface MemoryHealth {
  ok: boolean;
  name?: string;
  version?: string;
  memoryDir?: string;
  mcpUrl?: string;
  authRequired?: boolean;
  humanApiLocalOnly?: boolean;
}

/**
 * Unified async storage contract shared by:
 *  - Local Live Disk Mode (`httpAdapter` -> `/api/memory/*` -> `fileStore`)
 *  - Browser-Local Fallback Mode (`idbAdapter` -> existing IndexedDB `kv` store)
 */
export interface MemoryStore {
  listContexts(): Promise<Context[]>;
  getContext(contextId: string): Promise<Context | null>;
  createContext(name: string, slug?: string, objective?: string): Promise<Context>;
  updateContextObjective(contextId: string, objective?: string): Promise<Context>;
  deleteContext(contextId: string): Promise<void>;
  getEntries(contextId: string): Promise<LedgerEntry[]>;
  appendEntries(
    contextId: string,
    inputs: NewEntryInput[],
    options?: { expectedRevision?: number },
  ): Promise<{ context: Context; appended: LedgerEntry[]; entries: LedgerEntry[] }>;
  withdrawEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }>;
  reinstateEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }>;
  getPending(contextId: string): Promise<PendingUpdateRecord[]>;
  commitPending(
    contextId: string,
    pendingIds?: string[],
    options?: { expectedRevision?: number },
  ): Promise<{
    context: Context;
    appended: LedgerEntry[];
    remainingPending: PendingUpdateRecord[];
  }>;
  rejectPending(
    contextId: string,
    pendingIds: string[],
  ): Promise<{ remainingPending: PendingUpdateRecord[]; rejectedCount: number }>;
  getDeliveryReceipts(contextId: string, limit?: number): Promise<DeliveryReceipt[]>;
  exportJsonl(contextId: string): Promise<string>;
  importJsonl(jsonlText: string): Promise<ContextSnapshot>;
}
