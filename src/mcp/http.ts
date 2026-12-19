import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { FileRepository } from "../storage/FileRepository.js";
import {
  assertSafeHttpBind,
  isBearerAuthorized,
  loadMcpAuthConfig,
} from "./disclosure.js";
import { acquireWriterLock } from "./stdio.js";
import { registerAraMcpTools } from "./tools.js";

/**
 * Standalone hardened Streamable HTTP MCP entrypoint (`npm run mcp:http`).
 * - Single-writer lock prevents running concurrent stdio + HTTP writers on one dir.
 * - Remote non-loopback bind is disabled by default unless ARA_ALLOW_REMOTE_MCP=true
 *   AND ARA_MCP_TOKEN are configured.
 */
export async function runHttpMcp(): Promise<void> {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number(process.env.PORT ?? 3333);
  const config = loadMcpAuthConfig();
  assertSafeHttpBind(host, config);

  const repo = new FileRepository();
  const release = await acquireWriterLock(repo.rootDir, "http");

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, mcp-session-id, mcp-protocol-version",
    );

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${host}:${port}`);
    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          mode: "http",
          version: "0.4.0",
          authRequired: Boolean(config.mcpToken),
          remoteEnabled: config.allowRemote,
        }),
      );
      return;
    }

    if (url.pathname !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found. Use POST /mcp or GET /health." }));
      return;
    }

    if (config.mcpToken && !isBearerAuthorized(req.headers.authorization, config.mcpToken)) {
      res.writeHead(401, {
        "Content-Type": "application/json",
        "WWW-Authenticate": 'Bearer realm="ara-memory"',
      });
      res.end(JSON.stringify({ error: "Unauthorized. Valid Bearer token required." }));
      return;
    }

    const mcpServer = new McpServer({ name: "ara-memory", version: "0.4.0" });
    registerAraMcpTools(mcpServer, repo, config, "http-client");
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      void transport.close();
      void mcpServer.close();
    });
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res);
  });

  const cleanup = () => {
    server.close();
    void release().finally(() => process.exit(0));
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  server.listen(port, host, () => {
    console.log(
      `ARA Phase 3 MCP HTTP listening at http://${host}:${port}/mcp [auth=${config.mcpToken ? "ON" : "OFF"}, remote=${config.allowRemote ? "ON" : "OFF"}]`,
    );
  });
}

if (process.argv[1] && process.argv[1].endsWith("http.ts")) {
  runHttpMcp().catch((err) => {
    console.error("[ARA MCP http] Failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
