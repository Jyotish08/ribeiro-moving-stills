import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Download, Plus, Upload } from "lucide-react";
import { LogsLayout } from "@/components/logs/LogsLayout";
import { useLogs } from "@/data/logStore";

export default function LogsIndex() {
  const { logs, ready, createLog, exportLogsJson, importLogsJson } = useLogs();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleNewLog = async () => {
    const created = await createLog("Untitled Log");
    navigate(`/logs/${created.slug}?edit=1`);
  };

  const handleExport = () => {
    const json = exportLogsJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ara-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { added, total } = await importLogsJson(text);
      setStatusMsg(`Imported ${added} new ${added === 1 ? "entry" : "entries"} (${total} total).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not import archive.");
    } finally {
      e.target.value = "";
    }
  };

  return (
    <LogsLayout
      backTo={{ label: "← ARA", to: "/" }}
      rightAction={
        <button
          type="button"
          onClick={handleNewLog}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-sm text-[#111111] hover:border-[#111111] transition-colors"
        >
          <Plus size={14} aria-hidden />
          <span>New Log</span>
        </button>
      }
    >
      <div className="max-w-[520px] mx-auto px-6 pt-28 sm:pt-36">
        <div className="pb-10 border-b border-[#EAEAEA]">
          <h1
            className="text-[17px] font-semibold tracking-[-0.01em] text-[#111111]"
            style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
          >
            Logs
          </h1>
          <p className="mt-2 text-[15px] leading-[1.65] tracking-[-0.01em] text-[#666666]">
            Minimalist field notes, interactive studies, and project documentation. Stored locally.
          </p>
        </div>

        {!ready ? (
          <p className="py-12 text-sm text-[#888888]">Loading entries…</p>
        ) : logs.length === 0 ? (
          <div className="py-14 space-y-4">
            <p className="text-[15px] text-[#666666]">No logs yet.</p>
            <button
              type="button"
              onClick={handleNewLog}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-sm text-[#111111] hover:border-[#111111] transition-colors"
            >
              <Plus size={14} aria-hidden />
              <span>Write your first log</span>
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#EAEAEA]">
            {logs.map((entry) => (
              <li key={entry.id}>
                <Link
                  to={`/logs/${entry.slug}`}
                  className="group block py-6 transition-colors"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <h2
                      className="text-[16px] font-semibold tracking-[-0.01em] text-[#111111] group-hover:underline underline-offset-4 decoration-[#CCCCCC] group-hover:decoration-[#111111]"
                      style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
                    >
                      {entry.title || "Untitled Log"}
                    </h2>
                    <time
                      dateTime={entry.date}
                      className="text-[13px] text-[#666666] tabular-nums shrink-0"
                    >
                      {entry.date}
                    </time>
                  </div>
                  {entry.subtitle && (
                    <p className="mt-1.5 text-[14.5px] leading-[1.6] text-[#666666]">
                      {entry.subtitle}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {/* Quiet Local-First Backup Bar */}
        <div className="mt-16 pt-6 border-t border-[#EAEAEA] flex flex-wrap items-center justify-between gap-3 text-xs text-[#666666]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 hover:text-[#111111] transition-colors"
            >
              <Download size={12} aria-hidden />
              <span>Export backup</span>
            </button>
            <span className="text-[#EAEAEA]">|</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 hover:text-[#111111] transition-colors"
            >
              <Upload size={12} aria-hidden />
              <span>Import backup</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImport}
              className="hidden"
            />
          </div>
          {statusMsg && <span className="text-[#111111]">{statusMsg}</span>}
        </div>
      </div>
    </LogsLayout>
  );
}
