import type { WorkspaceMode } from "../domain/types";
import { ConnectedRepository } from "./ConnectedRepository";
import { indexedDbRepository } from "./IndexedDbRepository";
import type { MemoryRepository } from "./MemoryRepository";

const MODE_STORAGE_KEY = "ara_workspace_mode_v2";

export interface RepositoryResolution {
  mode: WorkspaceMode;
  repository: MemoryRepository | null;
  label: string;
  unavailable: boolean;
  error?: string;
}

export function getSavedWorkspaceMode(): WorkspaceMode {
  if (typeof window === "undefined") return "browser";
  try {
    const raw = window.localStorage.getItem(MODE_STORAGE_KEY);
    return raw === "connected" ? "connected" : "browser";
  } catch {
    return "browser";
  }
}

export function saveWorkspaceMode(mode: WorkspaceMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    /* ignore storage errors */
  }
}

/**
 * Explicit repository selection.
 * CRITICAL INVARIANT: In "connected" mode, if local storage is unreachable,
 * NEVER silently fall back to a separate browser ledger.
 */
export async function resolveRepository(
  mode: WorkspaceMode = getSavedWorkspaceMode(),
  options?: { apiBase?: string; token?: string },
): Promise<RepositoryResolution> {
  if (mode === "browser") {
    return {
      mode: "browser",
      repository: indexedDbRepository,
      label: "Saved on this device",
      unavailable: false,
    };
  }

  const base = options?.apiBase ?? "/api/v2";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${base.replace(/\/+$/, "")}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Status ${res.status}`);
    return {
      mode: "connected",
      repository: new ConnectedRepository(base, options?.token),
      label: "Connected local folder",
      unavailable: false,
    };
  } catch {
    return {
      mode: "connected",
      repository: null,
      label: "Connected local folder",
      unavailable: true,
      error: "Your connected storage is unavailable",
    };
  }
}
