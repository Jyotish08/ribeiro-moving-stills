import type { SandboxV1Context, SandboxV1Entry } from "./sandboxV1";

const SANDBOX_CONTEXTS_KEY = "ara_sandbox_contexts_v1";
const sandboxEntriesKey = (id: string) => `ara_sandbox_entries_v1_${id}`;

export interface DetectedLegacyBrowserData {
  contexts: Array<{
    context: SandboxV1Context;
    entries: SandboxV1Entry[];
  }>;
  totalEntries: number;
}

/**
 * Safely detects legacy localStorage Sandbox data without modifying or deleting it.
 * Never silently picks browser vs. disk by timestamp — callers present an explicit review flow.
 */
export function detectLegacyBrowserStorage(): DetectedLegacyBrowserData | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SANDBOX_CONTEXTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    const contexts: DetectedLegacyBrowserData["contexts"] = [];
    let totalEntries = 0;

    for (const ctx of parsed as SandboxV1Context[]) {
      if (!ctx?.id || !ctx?.name) continue;
      let entries: SandboxV1Entry[] = [];
      const rawEntries = window.localStorage.getItem(sandboxEntriesKey(ctx.id));
      if (rawEntries) {
        const parsedEntries = JSON.parse(rawEntries);
        if (Array.isArray(parsedEntries)) {
          entries = parsedEntries as SandboxV1Entry[];
        }
      }
      totalEntries += entries.length;
      contexts.push({ context: ctx, entries });
    }

    if (contexts.length === 0) return null;
    return { contexts, totalEntries };
  } catch {
    return null;
  }
}
