import { idbGet, idbSet, idbDelete, withStorageLock } from '../db.js';
import { getActiveEntries } from './compiler.js';
import { computeProposalFingerprint } from './pullback.js';
import type { MemoryStore } from './store.js';
import {
  Context,
  ContextSnapshot,
  DeliveryReceipt,
  LedgerEntry,
  NewEntryInput,
  PendingUpdateRecord,
  getNextEntryId,
  normalizeDecisionKey,
  slugify,
} from './types.js';

const CONTEXTS_KEY = 'ara_memory_contexts_v1';
const entriesKey = (contextId: string) => `ara_memory_entries_v1_${contextId}`;
const pendingKey = (contextId: string) => `ara_memory_pending_v1_${contextId}`;
const receiptsKey = (contextId: string) => `ara_memory_receipts_v1_${contextId}`;

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ctx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Browser-local MemoryStore adapter using the existing ARA IndexedDB `kv` store
 * (`src/lib/db.ts`). Keeps DB_VERSION untouched and uses dedicated `ara_memory_*`
 * keys so existing Moments, rooms, logs, and media blobs are never affected.
 */
export class IndexedDbMemoryAdapter implements MemoryStore {
  private async readContexts(): Promise<Context[]> {
    const raw = await idbGet<Context[]>(CONTEXTS_KEY);
    return Array.isArray(raw) ? raw : [];
  }

  private async writeContexts(contexts: Context[]): Promise<void> {
    await idbSet(CONTEXTS_KEY, contexts);
  }

  private async readEntries(contextId: string): Promise<LedgerEntry[]> {
    const raw = await idbGet<LedgerEntry[]>(entriesKey(contextId));
    return Array.isArray(raw) ? raw : [];
  }

  private async writeEntries(contextId: string, entries: LedgerEntry[]): Promise<void> {
    await idbSet(entriesKey(contextId), entries);
  }

  private async readPending(contextId: string): Promise<PendingUpdateRecord[]> {
    const raw = await idbGet<PendingUpdateRecord[]>(pendingKey(contextId));
    return Array.isArray(raw) ? raw : [];
  }

  private async writePending(contextId: string, pending: PendingUpdateRecord[]): Promise<void> {
    await idbSet(pendingKey(contextId), pending);
  }

  private async resolveContext(idOrSlug: string): Promise<Context | null> {
    const needle = idOrSlug.trim();
    if (!needle) return null;
    const all = await this.readContexts();
    return all.find((c) => c.id === needle || c.slug === needle) ?? null;
  }

  async listContexts(): Promise<Context[]> {
    const contexts = await this.readContexts();
    return [...contexts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getContext(contextId: string): Promise<Context | null> {
    return this.resolveContext(contextId);
  }

  async createContext(name: string, slug?: string, objective?: string): Promise<Context> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Context name is required.');

    return withStorageLock(async () => {
      const contexts = await this.readContexts();
      const baseSlug = slugify(slug || trimmed);
      let finalSlug = baseSlug;
      let suffix = 2;
      while (contexts.some((c) => c.slug === finalSlug)) {
        finalSlug = `${baseSlug}-${suffix++}`;
      }

      const now = new Date().toISOString();
      const context: Context = {
        id: createId(),
        name: trimmed,
        slug: finalSlug,
        revision: 0,
        ...(objective?.trim() ? { objective: objective.trim() } : {}),
        createdAt: now,
        updatedAt: now,
      };

      await this.writeContexts([...contexts, context]);
      await this.writeEntries(context.id, []);
      await this.writePending(context.id, []);
      return context;
    });
  }

  async updateContextObjective(contextId: string, objective?: string): Promise<Context> {
    return withStorageLock(async () => {
      const contexts = await this.readContexts();
      const idx = contexts.findIndex((c) => c.id === contextId || c.slug === contextId);
      if (idx === -1) throw new Error(`Context not found: ${contextId}`);
      const updated: Context = {
        ...contexts[idx],
        objective: objective?.trim() || undefined,
        updatedAt: new Date().toISOString(),
      };
      if (!updated.objective) delete updated.objective;
      const next = [...contexts];
      next[idx] = updated;
      await this.writeContexts(next);
      return updated;
    });
  }

  async deleteContext(contextId: string): Promise<void> {
    await withStorageLock(async () => {
      const contexts = await this.readContexts();
      const target = contexts.find((c) => c.id === contextId || c.slug === contextId);
      if (!target) return;
      await this.writeContexts(contexts.filter((c) => c.id !== target.id));
      await idbDelete(entriesKey(target.id));
      await idbDelete(pendingKey(target.id));
      await idbDelete(receiptsKey(target.id));
    });
  }

  async getEntries(contextId: string): Promise<LedgerEntry[]> {
    const ctx = await this.resolveContext(contextId);
    if (!ctx) throw new Error(`Context not found: ${contextId}`);
    return this.readEntries(ctx.id);
  }

  async appendEntries(
    contextId: string,
    inputs: NewEntryInput[],
    options?: { expectedRevision?: number },
  ): Promise<{ context: Context; appended: LedgerEntry[]; entries: LedgerEntry[] }> {
    return withStorageLock(async () => {
      const contexts = await this.readContexts();
      const idx = contexts.findIndex((c) => c.id === contextId || c.slug === contextId);
      if (idx === -1) throw new Error(`Context not found: ${contextId}`);
      const current = contexts[idx];

      if (
        options?.expectedRevision !== undefined &&
        current.revision !== options.expectedRevision
      ) {
        throw new Error(
          `Revision conflict: expected REV ${options.expectedRevision}, but context is at REV ${current.revision}.`,
        );
      }

      const existing = await this.readEntries(current.id);
      if (inputs.length === 0) {
        return { context: current, appended: [], entries: existing };
      }

      const nextRevision = current.revision + 1;
      const now = new Date().toISOString();
      const working = [...existing];
      const appended: LedgerEntry[] = [];

      for (const input of inputs) {
        const text = input.text.trim();
        if (!text) throw new Error('Ledger entry text cannot be empty.');
        if (input.state === 'rejected' && !input.reason?.trim()) {
          throw new Error('Rejected entries require a reason.');
        }

        const entry: LedgerEntry = {
          id: getNextEntryId(working, input.state),
          contextId: current.id,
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
          ...(input.momentIds?.length ? { momentIds: input.momentIds } : {}),
          ...(input.evidenceRefs?.length ? { evidenceRefs: input.evidenceRefs } : {}),
          createdAt: now,
          revision: nextRevision,
        };
        working.push(entry);
        appended.push(entry);
      }

      const updated: Context = { ...current, revision: nextRevision, updatedAt: now };
      const nextContexts = [...contexts];
      nextContexts[idx] = updated;
      await this.writeContexts(nextContexts);
      await this.writeEntries(current.id, working);

      return { context: updated, appended, entries: working };
    });
  }

  async withdrawEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }> {
    return withStorageLock(async () => {
      const contexts = await this.readContexts();
      const idx = contexts.findIndex((c) => c.id === contextId || c.slug === contextId);
      if (idx === -1) throw new Error(`Context not found: ${contextId}`);
      const current = contexts[idx];

      const existing = await this.readEntries(current.id);
      const needle = entryId.trim().toUpperCase();
      const entryIdx = existing.findIndex((e) => e.id.toUpperCase() === needle);
      if (entryIdx === -1) throw new Error(`Entry not found: ${entryId}`);
      if (existing[entryIdx].withdrawn) return { context: current, entries: existing };

      const now = new Date().toISOString();
      const nextRevision = current.revision + 1;
      const updatedEntries = existing.map((e, i) =>
        i === entryIdx ? { ...e, withdrawn: true, withdrawnAt: now, revision: nextRevision } : e,
      );
      const updated: Context = { ...current, revision: nextRevision, updatedAt: now };
      const nextContexts = [...contexts];
      nextContexts[idx] = updated;
      await this.writeContexts(nextContexts);
      await this.writeEntries(current.id, updatedEntries);
      return { context: updated, entries: updatedEntries };
    });
  }

  async reinstateEntry(
    contextId: string,
    entryId: string,
  ): Promise<{ context: Context; entries: LedgerEntry[] }> {
    return withStorageLock(async () => {
      const contexts = await this.readContexts();
      const idx = contexts.findIndex((c) => c.id === contextId || c.slug === contextId);
      if (idx === -1) throw new Error(`Context not found: ${contextId}`);
      const current = contexts[idx];

      const existing = await this.readEntries(current.id);
      const needle = entryId.trim().toUpperCase();
      const entryIdx = existing.findIndex((e) => e.id.toUpperCase() === needle);
      if (entryIdx === -1) throw new Error(`Entry not found: ${entryId}`);
      if (!existing[entryIdx].withdrawn) return { context: current, entries: existing };

      const now = new Date().toISOString();
      const nextRevision = current.revision + 1;
      const updatedEntries = existing.map((e, i) => {
        if (i !== entryIdx) return e;
        const copy = { ...e, revision: nextRevision };
        delete copy.withdrawn;
        delete copy.withdrawnAt;
        return copy;
      });
      const updated: Context = { ...current, revision: nextRevision, updatedAt: now };
      const nextContexts = [...contexts];
      nextContexts[idx] = updated;
      await this.writeContexts(nextContexts);
      await this.writeEntries(current.id, updatedEntries);
      return { context: updated, entries: updatedEntries };
    });
  }

  async getPending(contextId: string): Promise<PendingUpdateRecord[]> {
    const ctx = await this.resolveContext(contextId);
    if (!ctx) throw new Error(`Context not found: ${contextId}`);
    return this.readPending(ctx.id);
  }

  async stagePending(
    contextId: string,
    items: Array<NewEntryInput & { basedOnRevision?: number }>,
    source = 'browser',
  ): Promise<PendingUpdateRecord[]> {
    return withStorageLock(async () => {
      const ctx = await this.resolveContext(contextId);
      if (!ctx) throw new Error(`Context not found: ${contextId}`);
      const existingPending = await this.readPending(ctx.id);
      const existingEntries = await this.readEntries(ctx.id);
      const active = getActiveEntries(existingEntries, true);

      const known = new Set<string>();
      for (const p of existingPending) known.add(p.fingerprint || computeProposalFingerprint(p));
      for (const e of active) known.add(computeProposalFingerprint(e));

      const now = new Date().toISOString();
      const added: PendingUpdateRecord[] = [];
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
        if (known.has(fp)) continue;
        known.add(fp);
        added.push({
          pendingId: `P${createId().slice(0, 8).toUpperCase()}`,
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
          ...(item.momentIds?.length ? { momentIds: item.momentIds } : {}),
          ...(item.evidenceRefs?.length ? { evidenceRefs: item.evidenceRefs } : {}),
          basedOnRevision: item.basedOnRevision ?? ctx.revision,
          stagedAt: now,
          source,
        });
      }

      const combined = [...existingPending, ...added];
      await this.writePending(ctx.id, combined);
      return combined;
    });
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
    return withStorageLock(async () => {
      const contexts = await this.readContexts();
      const idx = contexts.findIndex((c) => c.id === contextId || c.slug === contextId);
      if (idx === -1) throw new Error(`Context not found: ${contextId}`);
      const current = contexts[idx];

      if (
        options?.expectedRevision !== undefined &&
        current.revision !== options.expectedRevision
      ) {
        throw new Error(
          `Revision conflict: expected REV ${options.expectedRevision}, but context is at REV ${current.revision}.`,
        );
      }

      const allPending = await this.readPending(current.id);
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
        return { context: current, appended: [], remainingPending: remaining };
      }

      const existing = await this.readEntries(current.id);
      const nextRevision = current.revision + 1;
      const now = new Date().toISOString();
      const working = [...existing];
      const appended: LedgerEntry[] = [];

      for (const p of toCommit) {
        if (p.state === 'rejected' && !p.reason?.trim()) {
          throw new Error(`Pending rejected item ${p.pendingId} is missing a mandatory reason.`);
        }
        const entry: LedgerEntry = {
          id: getNextEntryId(working, p.state),
          contextId: current.id,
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

      const updated: Context = { ...current, revision: nextRevision, updatedAt: now };
      const nextContexts = [...contexts];
      nextContexts[idx] = updated;
      await this.writeContexts(nextContexts);
      await this.writeEntries(current.id, working);
      await this.writePending(current.id, remaining);

      return { context: updated, appended, remainingPending: remaining };
    });
  }

  async rejectPending(
    contextId: string,
    pendingIds: string[],
  ): Promise<{ remainingPending: PendingUpdateRecord[]; rejectedCount: number }> {
    return withStorageLock(async () => {
      const ctx = await this.resolveContext(contextId);
      if (!ctx) throw new Error(`Context not found: ${contextId}`);
      const allPending = await this.readPending(ctx.id);
      const dropSet = new Set(pendingIds.map((id) => id.trim().toUpperCase()));
      const remaining = allPending.filter((p) => !dropSet.has(p.pendingId.toUpperCase()));
      await this.writePending(ctx.id, remaining);
      return {
        remainingPending: remaining,
        rejectedCount: allPending.length - remaining.length,
      };
    });
  }

  async getDeliveryReceipts(contextId: string, limit = 25): Promise<DeliveryReceipt[]> {
    const ctx = await this.resolveContext(contextId);
    if (!ctx) throw new Error(`Context not found: ${contextId}`);
    const raw = await idbGet<DeliveryReceipt[]>(receiptsKey(ctx.id));
    if (!Array.isArray(raw)) return [];
    return raw.slice(-limit).reverse();
  }

  async exportJsonl(contextId: string): Promise<string> {
    const ctx = await this.resolveContext(contextId);
    if (!ctx) throw new Error(`Context not found: ${contextId}`);
    const entries = await this.readEntries(ctx.id);
    const lines = [
      JSON.stringify({ type: 'context', ...ctx }),
      ...entries.map((entry) => JSON.stringify({ type: 'entry', ...entry })),
    ];
    return `${lines.join('\n')}\n`;
  }

  async importJsonl(jsonlText: string): Promise<ContextSnapshot> {
    const lines = jsonlText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) throw new Error('JSONL file is empty.');

    let importedCtx: Partial<Context> | null = null;
    const importedEntries: LedgerEntry[] = [];

    for (const line of lines) {
      const obj = JSON.parse(line) as Record<string, unknown>;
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
          ...(Array.isArray(obj.momentIds)
            ? { momentIds: obj.momentIds.filter((v): v is string => typeof v === 'string') }
            : {}),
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

    const contexts = await this.readContexts();
    await this.writeContexts(contexts.map((c) => (c.id === finalContext.id ? finalContext : c)));
    await this.writeEntries(finalContext.id, normalized);

    return { context: finalContext, entries: normalized };
  }
}

export const idbMemoryStore = new IndexedDbMemoryAdapter();
