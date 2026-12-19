import * as fs from "node:fs/promises";
import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { FileRepository } from "../storage/FileRepository.js";
import { loadMcpAuthConfig } from "./disclosure.js";
import { registerAraMcpTools } from "./tools.js";

interface WriterLock {
  mode: "stdio" | "http";
  pid: number;
  startedAt: string;
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function acquireWriterLock(
  rootDir: string,
  mode: "stdio" | "http",
): Promise<() => Promise<void>> {
  await fs.mkdir(rootDir, { recursive: true });
  const lockPath = path.join(rootDir, ".ara-writer.lock");
  try {
    const raw = await fs.readFile(lockPath, "utf8");
    const existing = JSON.parse(raw) as WriterLock;
    if (existing.pid && existing.pid !== process.pid && isPidAlive(existing.pid)) {
      throw new Error(
        `Single-writer conflict: "${existing.mode}" MCP process (PID ${existing.pid}) already owns "${rootDir}". Stop it before starting "${mode}" mode.`,
      );
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw err;
    }
  }

  const lock: WriterLock = {
    mode,
    pid: process.pid,
    startedAt: new Date().toISOString(),
  };
  await fs.writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");

  return async () => {
    try {
      const raw = await fs.readFile(lockPath, "utf8");
      const current = JSON.parse(raw) as WriterLock;
      if (current.pid === process.pid) {
        await fs.unlink(lockPath);
      }
    } catch {
      // Ignore cleanup errors
    }
  };
}

export async function runStdioMcp(): Promise<void> {
  const repo = new FileRepository();
  const config = loadMcpAuthConfig();
  const release = await acquireWriterLock(repo.rootDir, "stdio");

  const cleanup = () => {
    void release().finally(() => process.exit(0));
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  const server = new McpServer({ name: "ara-memory", version: "0.4.0" });
  registerAraMcpTools(server, repo, config, "stdio-client");
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// Allow direct invocation via `tsx src/mcp/stdio.ts`
if (process.argv[1] && process.argv[1].endsWith("stdio.ts")) {
  runStdioMcp().catch((err) => {
    console.error("[ARA MCP stdio] Failed to start:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
