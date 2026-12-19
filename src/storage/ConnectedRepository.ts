import type {
  Asset,
  AssetHash,
  Context,
  Id,
  PendingProposal,
  WorkspaceCommit,
  WorkspaceState,
} from "../domain/types";
import type { CommitCommand, MemoryRepository, StoredAssetResult } from "./MemoryRepository";

const DEFAULT_BASE = "/api/v2";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export class ConnectedStorageUnavailableError extends Error {
  constructor(message = "Your connected storage is unavailable.") {
    super(message);
    this.name = "ConnectedStorageUnavailableError";
  }
}

/**
 * Browser adapter talking strictly to the local app service (/api/v2/*).
 * NEVER silently falls back to a separate browser ledger when unreachable.
 */
export class ConnectedRepository implements MemoryRepository {
  private readonly baseUrl: string;
  private readonly token?: string;

  constructor(baseUrl = DEFAULT_BASE, token?: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = token;
  }

  private async req<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          ...(init?.headers ?? {}),
        },
      });
    } catch {
      throw new ConnectedStorageUnavailableError();
    }

    const text = await res.text();
    let json: (T & { error?: string }) | null = null;
    try {
      json = text ? (JSON.parse(text) as T & { error?: string }) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      throw new Error(json?.error || `Connected storage request failed (${res.status}).`);
    }
    return (json ?? {}) as T;
  }

  async listContexts(): Promise<Context[]> {
    const data = await this.req<{ contexts: Context[] }>("/contexts");
    return data.contexts;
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
    const data = await this.req<{ commits: WorkspaceCommit[] }>(
      `/contexts/${encodeURIComponent(idOrSlug)}/commits`,
    );
    return data.commits;
  }

  async getState(idOrSlug: Id): Promise<WorkspaceState | null> {
    try {
      const data = await this.req<{ state: WorkspaceState | null }>(
        `/contexts/${encodeURIComponent(idOrSlug)}`,
      );
      return data.state;
    } catch (err) {
      if (err instanceof Error && err.message.includes("404")) return null;
      throw err;
    }
  }

  async commit(
    command: CommitCommand,
  ): Promise<{ commit: WorkspaceCommit; state: WorkspaceState }> {
    return this.req("/commands/commit", {
      method: "POST",
      body: JSON.stringify(command),
    });
  }

  async listPending(idOrSlug: Id): Promise<PendingProposal[]> {
    const data = await this.req<{ pending: PendingProposal[] }>(
      `/contexts/${encodeURIComponent(idOrSlug)}/pending`,
    );
    return data.pending;
  }

  async stageProposal(
    idOrSlug: Id,
    proposal: Omit<PendingProposal, "id" | "contextId" | "stagedAt">,
  ): Promise<PendingProposal> {
    const data = await this.req<{ proposal: PendingProposal }>(
      `/contexts/${encodeURIComponent(idOrSlug)}/pending`,
      {
        method: "POST",
        body: JSON.stringify(proposal),
      },
    );
    return data.proposal;
  }

  async dismissProposal(idOrSlug: Id, proposalId: Id): Promise<boolean> {
    const data = await this.req<{ dismissed: boolean }>(
      `/contexts/${encodeURIComponent(idOrSlug)}/pending/${encodeURIComponent(proposalId)}`,
      { method: "DELETE" },
    );
    return data.dismissed;
  }

  async putAsset(
    bytes: Uint8Array,
    meta: Omit<Asset, "hash" | "sizeBytes" | "createdAt">,
  ): Promise<Asset> {
    const data = await this.req<{ asset: Asset }>("/assets", {
      method: "POST",
      body: JSON.stringify({
        base64: bytesToBase64(bytes),
        meta,
      }),
    });
    return data.asset;
  }

  async getAsset(hash: AssetHash): Promise<StoredAssetResult | null> {
    const data = await this.req<{ asset: Asset; base64: string }>(
      `/assets/${encodeURIComponent(hash)}`,
    );
    return { asset: data.asset, bytes: base64ToBytes(data.base64) };
  }
}
