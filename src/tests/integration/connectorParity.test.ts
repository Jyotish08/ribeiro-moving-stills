import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertSafeHttpBind,
  isBearerAuthorized,
  isSpaceAuthorized,
  loadMcpAuthConfig,
} from "../../mcp/disclosure";
import { acquireWriterLock } from "../../mcp/stdio";
import { ContextBundleService } from "../../services/ContextBundleService";
import { MemoryService } from "../../services/MemoryService";
import { FileRepository } from "../../storage/FileRepository";

const tempDirs: string[] = [];

async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ara-p3-parity-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("connector parity, single-writer lock, and HTTP auth guard", () => {
  it("reads identical authorized state for human UI and MCP without requiring MCP", async () => {
    const dir = await makeTempDir();
    const repo = new FileRepository(dir);
    const memory = new MemoryService(repo);
    const bundleService = new ContextBundleService();

    const created = await memory.createSpace("Shared Studio");
    const updated = await memory.addDecision(created.context.id, {
      state: "confirmed",
      text: "Keep homepage monochrome.",
      visibility: "summary_allowed",
    });

    const uiBundle = bundleService.compile(updated, { scope: "human_share" });
    const mcpState = await repo.getState(created.context.slug);
    const mcpBundle = bundleService.compile(mcpState!, { scope: "ai" });

    expect(mcpBundle.revisionRef.revision).toBe(uiBundle.revisionRef.revision);
    expect(mcpBundle.includedDecisions.map((d) => d.id)).toEqual(
      uiBundle.includedDecisions.map((d) => d.id),
    );
    expect(isSpaceAuthorized(created.context, [created.context.slug])).toBe(true);
    expect(isSpaceAuthorized(created.context, ["other-space"])).toBe(false);
  });

  it("enforces single-writer lock across stdio/http on the same ARA_MEMORY_DIR", async () => {
    const dir = await makeTempDir();
    const release = await acquireWriterLock(dir, "http");

    // Simulate a second writer PID already owning the lockfile
    const lockPath = path.join(dir, ".ara-writer.lock");
    await fs.writeFile(
      lockPath,
      JSON.stringify({ mode: "http", pid: process.ppid || 1, startedAt: new Date().toISOString() }),
      "utf8",
    );

    await expect(acquireWriterLock(dir, "stdio")).rejects.toThrow(/Single-writer conflict/i);
    await fs.unlink(lockPath);
    await release();
  });

  it("blocks remote non-loopback HTTP MCP unless explicitly enabled with Bearer token", () => {
    const defaultCfg = loadMcpAuthConfig({});
    expect(() => assertSafeHttpBind("0.0.0.0", defaultCfg)).toThrow(/disabled by default/i);
    expect(() => assertSafeHttpBind("127.0.0.1", defaultCfg)).not.toThrow();

    const remoteNoToken = loadMcpAuthConfig({ ARA_ALLOW_REMOTE_MCP: "true" });
    expect(() => assertSafeHttpBind("0.0.0.0", remoteNoToken)).toThrow(/ARA_MCP_TOKEN/i);

    const remoteOk = loadMcpAuthConfig({
      ARA_ALLOW_REMOTE_MCP: "true",
      ARA_MCP_TOKEN: "secret-123",
    });
    expect(() => assertSafeHttpBind("0.0.0.0", remoteOk)).not.toThrow();
    expect(isBearerAuthorized("Bearer secret-123", "secret-123")).toBe(true);
    expect(isBearerAuthorized("Bearer wrong", "secret-123")).toBe(false);
    expect(isBearerAuthorized(undefined, "secret-123")).toBe(false);
  });
});
