import { useEffect, useState } from "react";
import { HardDrive, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export type BackupStatus = "none" | "requested" | "written" | "verified_restore";

interface StorageHealthProps {
  mode: "browser" | "connected";
  backupStatus?: BackupStatus;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const BACKUP_LABELS: Record<BackupStatus, string> = {
  none: "No backup recorded yet",
  requested: "Backup requested (not confirmed written)",
  written: "Backup written (restore not yet verified)",
  verified_restore: "Backup restore verified",
};

/**
 * Honest local storage usage, browser persistence status, and backup state
 * distinguishing requested, written, and verified restore.
 */
export function StorageHealth({ mode, backupStatus = "none" }: StorageHealthProps) {
  const [usage, setUsage] = useState<number | null>(null);
  const [quota, setQuota] = useState<number | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        if (navigator.storage?.estimate) {
          const est = await navigator.storage.estimate();
          if (active) {
            setUsage(est.usage ?? null);
            setQuota(est.quota ?? null);
          }
        }
        if (navigator.storage?.persisted) {
          const p = await navigator.storage.persisted();
          if (active) setPersisted(p);
        }
      } catch {
        // Ignore unsupported environments
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, []);

  const requestPersistence = async () => {
    if (!navigator.storage?.persist) return;
    setRequesting(true);
    try {
      const granted = await navigator.storage.persist();
      setPersisted(granted);
    } finally {
      setRequesting(false);
    }
  };

  return (
    <section className="rounded-md border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <HardDrive size={13} aria-hidden />
          Storage health
        </h3>
        <span className="text-[10px] font-mono-meta text-muted-foreground uppercase">
          {mode === "connected" ? "Local folder" : "This browser"}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="rounded border border-[var(--ara-hairline)] bg-background p-2.5">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Usage</p>
          <p className="text-foreground mt-0.5">
            {usage !== null ? formatBytes(usage) : "Unavailable"}
            {quota !== null ? ` / ${formatBytes(quota)}` : ""}
          </p>
        </div>

        <div className="rounded border border-[var(--ara-hairline)] bg-background p-2.5">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Persistence</p>
          <p className="text-foreground mt-0.5">
            {persisted === true
              ? "Persistent granted"
              : persisted === false
                ? "Best-effort (may be evicted)"
                : "Unknown"}
          </p>
        </div>

        <div className="rounded border border-[var(--ara-hairline)] bg-background p-2.5">
          <p className="text-[10px] font-mono-meta text-muted-foreground">Backup state</p>
          <p className="text-foreground mt-0.5 inline-flex items-center gap-1">
            {backupStatus === "verified_restore" && <ShieldCheck size={12} />}
            <span>{BACKUP_LABELS[backupStatus]}</span>
          </p>
        </div>
      </div>

      {persisted === false && mode === "browser" && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={requesting}
            onClick={() => void requestPersistence()}
            className="h-7 text-[11px] border-[var(--ara-hairline)]"
          >
            Request persistent storage
          </Button>
        </div>
      )}
    </section>
  );
}
