import { evaluateDisclosure, type DisclosureEvaluation } from "../domain/disclosure.js";
import type { Context, LedgerEntry, MaterialSelection } from "../domain/types.js";

export interface McpAuthConfig {
  mcpToken: string;
  adminToken: string;
  allowRemote: boolean;
  allowCreateContext: boolean;
  allowLocalDirectCommit: boolean;
  allowedOrigins: string[];
  allowedContexts: string[];
}

export function loadMcpAuthConfig(env: NodeJS.ProcessEnv = process.env): McpAuthConfig {
  return {
    mcpToken: env.ARA_MCP_TOKEN?.trim() || env.ARA_API_TOKEN?.trim() || "",
    adminToken: env.ARA_ADMIN_TOKEN?.trim() || "",
    allowRemote: env.ARA_ALLOW_REMOTE_MCP === "true",
    allowCreateContext: env.ARA_ALLOW_MCP_CREATE_CONTEXT === "true",
    allowLocalDirectCommit: env.ARA_ALLOW_LOCAL_MCP_COMMIT === "true",
    allowedOrigins: (env.ARA_ALLOWED_ORIGINS?.trim() || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    allowedContexts: (env.ARA_ALLOWED_CONTEXTS?.trim() || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}

/**
 * Checks whether the given Space slug or ID is authorized for MCP access.
 */
export function isSpaceAuthorized(
  ctx: Pick<Context, "id" | "slug">,
  allowedContexts: string[],
): boolean {
  if (allowedContexts.length === 0) return true;
  return (
    allowedContexts.includes(ctx.slug.toLowerCase()) ||
    allowedContexts.includes(ctx.id.toLowerCase())
  );
}

/**
 * Applies strict AI-connector disclosure policy to ledger entries.
 */
export function filterEntriesForMcp(entries: LedgerEntry[]): DisclosureEvaluation<LedgerEntry> {
  return evaluateDisclosure(entries, "ai");
}

/**
 * Filters reusable selections to only explicitly `evidence_allowed` items.
 */
export function filterSelectionsForMcpEvidence(
  selections: MaterialSelection[],
): MaterialSelection[] {
  return selections.filter((s) => s.visibility === "evidence_allowed");
}

/**
 * Validates HTTP bind safety: remote non-loopback exposure requires BOTH
 * `ARA_ALLOW_REMOTE_MCP=true` AND a non-empty `ARA_MCP_TOKEN`.
 */
export function assertSafeHttpBind(host: string, config: McpAuthConfig): void {
  const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (isLoopback) return;
  if (!config.allowRemote) {
    throw new Error(
      `Refusing to bind MCP HTTP server to non-loopback host "${host}". Remote HTTP access is disabled by default. Set ARA_ALLOW_REMOTE_MCP=true and ARA_MCP_TOKEN to enable it explicitly.`,
    );
  }
  if (!config.mcpToken) {
    throw new Error(
      `Refusing to expose MCP HTTP server on "${host}" without ARA_MCP_TOKEN set.`,
    );
  }
}

/**
 * Checks explicit Bearer token authorization for MCP HTTP requests.
 */
export function isBearerAuthorized(
  authHeader: string | undefined,
  expectedToken: string,
): boolean {
  if (!expectedToken) return false;
  if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  return provided.length > 0 && provided === expectedToken;
}
