import { useState } from "react";
import { Plug } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Optional power-user MCP connector configuration tucked inside Advanced settings.
 * Remote HTTP access stays disabled by default.
 */
export function AIConnections() {
  const [enabled, setEnabled] = useState(false);
  const [health, setHealth] = useState<string>("Not checked");

  const checkHealth = async () => {
    try {
      const res = await fetch("/health");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { ok?: boolean; version?: string; authRequired?: boolean };
      setHealth(
        json.ok
          ? `Connected (v${json.version ?? "?"}, auth ${json.authRequired ? "ON" : "OFF"})`
          : "Unavailable",
      );
    } catch {
      setHealth("Disconnected — standalone mode works normally.");
    }
  };

  return (
    <section className="rounded border border-[var(--ara-hairline)] bg-background p-3.5 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Plug size={12} aria-hidden />
            Desktop AI connector (optional MCP)
          </h4>
          <p className="text-[11px] text-muted-foreground">
            Remote HTTP access is disabled by default. Standalone Copy/Share always works without MCP.
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="accent-foreground"
          />
          <span>Show setup</span>
        </label>
      </div>

      {enabled && (
        <div className="space-y-2 pt-2 border-t border-[var(--ara-hairline)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">Status: {health}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void checkHealth()}
              className="h-7 text-[11px] border-[var(--ara-hairline)]"
            >
              Check connection
            </Button>
          </div>
          <pre className="rounded border border-[var(--ara-hairline)] bg-[var(--ara-surface)] p-2.5 text-[10px] font-mono-meta whitespace-pre-wrap text-foreground/90">
{`# Local stdio MCP (desktop clients)
npx tsx src/mcp/stdio.ts

# Authenticated Streamable HTTP MCP (single writer)
$env:ARA_MCP_TOKEN="your-secret-token"
npm run mcp:http`}
          </pre>
        </div>
      )}
    </section>
  );
}
