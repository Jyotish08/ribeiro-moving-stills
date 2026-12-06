import { useState, useEffect, useCallback } from "react";
import { idbGet, idbSet, isIndexedDBAvailable } from "@/lib/db";
import { seedLogs, type LogEntry } from "./logs";

const LOGS_IDB_KEY = "ara-logs-v1";
const LOGS_LS_KEY = "ara-logs-v1";

function cloneSeed(): LogEntry[] {
  return JSON.parse(JSON.stringify(seedLogs)) as LogEntry[];
}

async function readStoredLogs(): Promise<LogEntry[]> {
  try {
    if (isIndexedDBAvailable()) {
      const data = await idbGet<LogEntry[]>(LOGS_IDB_KEY);
      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(LOGS_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as LogEntry[];
      }
    }
  } catch {
    // Ignore parse errors
  }

  return cloneSeed();
}

async function persistLogs(logs: LogEntry[]): Promise<void> {
  try {
    localStorage.setItem(LOGS_LS_KEY, JSON.stringify(logs));
  } catch {
    // Ignore storage quota errors
  }

  try {
    if (isIndexedDBAvailable()) {
      await idbSet(LOGS_IDB_KEY, logs);
    }
  } catch {
    // Ignore IDB errors
  }
}

export function slugifyLogTitle(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return base || `log-${Date.now().toString(36)}`;
}

export function ensureUniqueSlug(slug: string, existing: LogEntry[], ignoreId?: string): string {
  const taken = new Set(existing.filter((l) => l.id !== ignoreId).map((l) => l.slug));
  if (!taken.has(slug)) return slug;
  let n = 2;
  while (taken.has(`${slug}-${n}`)) n += 1;
  return `${slug}-${n}`;
}

export function useLogs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    readStoredLogs().then((loaded) => {
      if (!active) return;
      setLogs(loaded);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const saveLog = useCallback(async (entry: LogEntry): Promise<LogEntry> => {
    const current = await readStoredLogs();
    const uniqueSlug = ensureUniqueSlug(entry.slug || slugifyLogTitle(entry.title), current, entry.id);
    const updatedEntry: LogEntry = {
      ...entry,
      slug: uniqueSlug,
      updatedAt: new Date().toISOString(),
    };
    const exists = current.some((l) => l.id === updatedEntry.id);
    const next = exists
      ? current.map((l) => (l.id === updatedEntry.id ? updatedEntry : l))
      : [updatedEntry, ...current];
    await persistLogs(next);
    setLogs(next);
    return updatedEntry;
  }, []);

  const createLog = useCallback(async (title = "Untitled Log"): Promise<LogEntry> => {
    const current = await readStoredLogs();
    const id = `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const slug = ensureUniqueSlug(slugifyLogTitle(title), current);
    const today = new Date().toISOString().slice(0, 10);
    const entry: LogEntry = {
      id,
      slug,
      title,
      subtitle: "",
      date: today,
      updatedAt: new Date().toISOString(),
      blocks: [
        {
          id: `b-${Date.now().toString(36)}`,
          type: "prose",
          content: "Write your notes here. Use ## for headings and [label](https://...) for links.",
        },
      ],
    };
    const next = [entry, ...current];
    await persistLogs(next);
    setLogs(next);
    return entry;
  }, []);

  const deleteLog = useCallback(async (id: string): Promise<void> => {
    const current = await readStoredLogs();
    const next = current.filter((l) => l.id !== id);
    await persistLogs(next);
    setLogs(next);
  }, []);

  const exportLogsJson = useCallback((): string => {
    return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), logs }, null, 2);
  }, [logs]);

  const importLogsJson = useCallback(async (rawJson: string): Promise<{ added: number; total: number }> => {
    const parsed = JSON.parse(rawJson);
    const incoming: LogEntry[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.logs) ? parsed.logs : [];
    if (!incoming.length) {
      throw new Error("No valid log entries found in archive.");
    }
    const current = await readStoredLogs();
    const existingIds = new Set(current.map((l) => l.id));
    let added = 0;
    const merged = [...current];
    for (const item of incoming) {
      if (item && typeof item.id === "string" && typeof item.title === "string" && !existingIds.has(item.id)) {
        const slug = ensureUniqueSlug(item.slug || slugifyLogTitle(item.title), merged);
        merged.push({ ...item, slug });
        existingIds.add(item.id);
        added += 1;
      }
    }
    await persistLogs(merged);
    setLogs(merged);
    return { added, total: merged.length };
  }, []);

  return {
    logs,
    ready,
    saveLog,
    createLog,
    deleteLog,
    exportLogsJson,
    importLogsJson,
  };
}

export function useLog(slug: string | undefined) {
  const store = useLogs();
  const log = slug ? store.logs.find((l) => l.slug === slug) : undefined;
  return {
    ...store,
    log,
  };
}
