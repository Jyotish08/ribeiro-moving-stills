import type { IncomingMessage, ServerResponse } from "node:http";
import type { Asset, PendingProposal } from "../domain/types.js";
import type { CommitCommand } from "../storage/MemoryRepository.js";
import type { FileRepository } from "../storage/FileRepository.js";

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

/**
 * Handles human-authorized commands for Connected Local Disk Mode (`/api/v2/*`).
 * Browser callers submit typed commands validated against the single-writer
 * FileRepository and its optimistic revision concurrency check.
 */
export async function handleHumanCommandRoute(
  repo: FileRepository,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  if (!url.pathname.startsWith("/api/v2")) return false;

  const parts = url.pathname.replace(/^\/api\/v2\/?/, "").split("/").filter(Boolean);
  const method = req.method ?? "GET";

  try {
    // GET /api/v2/health
    if (parts.length === 1 && parts[0] === "health" && method === "GET") {
      sendJson(res, 200, { ok: true, schemaVersion: 2, memoryDir: repo.rootDir });
      return true;
    }

    // GET /api/v2/contexts
    if (parts.length === 1 && parts[0] === "contexts" && method === "GET") {
      const contexts = await repo.listContexts();
      sendJson(res, 200, { contexts });
      return true;
    }

    // POST /api/v2/commands/commit
    if (
      parts.length === 2 &&
      parts[0] === "commands" &&
      parts[1] === "commit" &&
      method === "POST"
    ) {
      const body = await readJsonBody<CommitCommand>(req);
      const result = await repo.commit({
        contextId: body.contextId,
        expectedRevision: body.expectedRevision,
        author: body.author || "user",
        summary: body.summary || "Approved update",
        events: body.events ?? [],
      });
      sendJson(res, 200, result);
      return true;
    }

    // POST /api/v2/assets
    if (parts.length === 1 && parts[0] === "assets" && method === "POST") {
      const body = await readJsonBody<{
        base64: string;
        meta: Omit<Asset, "hash" | "sizeBytes" | "createdAt">;
      }>(req);
      const bytes = new Uint8Array(Buffer.from(body.base64 ?? "", "base64"));
      const asset = await repo.putAsset(bytes, body.meta);
      sendJson(res, 201, { asset });
      return true;
    }

    // GET /api/v2/assets/:hash
    if (parts.length === 2 && parts[0] === "assets" && method === "GET") {
      const hash = decodeURIComponent(parts[1]);
      const stored = await repo.getAsset(hash);
      if (!stored) {
        sendJson(res, 404, { error: `Asset not found: ${hash}` });
        return true;
      }
      sendJson(res, 200, {
        asset: stored.asset,
        base64: Buffer.from(stored.bytes).toString("base64"),
      });
      return true;
    }

    // /api/v2/contexts/:idOrSlug/...
    if (parts.length >= 2 && parts[0] === "contexts") {
      const idOrSlug = decodeURIComponent(parts[1]);

      if (parts.length === 2 && method === "GET") {
        const state = await repo.getState(idOrSlug);
        if (!state) {
          sendJson(res, 404, { error: `Space not found: ${idOrSlug}` });
          return true;
        }
        sendJson(res, 200, { state });
        return true;
      }

      if (parts.length === 3 && parts[2] === "commits" && method === "GET") {
        const commits = await repo.getCommits(idOrSlug);
        sendJson(res, 200, { commits });
        return true;
      }

      if (parts.length === 3 && parts[2] === "pending" && method === "GET") {
        const pending = await repo.listPending(idOrSlug);
        sendJson(res, 200, { pending });
        return true;
      }

      if (parts.length === 3 && parts[2] === "pending" && method === "POST") {
        const body = await readJsonBody<Omit<PendingProposal, "id" | "contextId" | "stagedAt">>(req);
        const proposal = await repo.stageProposal(idOrSlug, body);
        sendJson(res, 201, { proposal });
        return true;
      }

      if (parts.length === 4 && parts[2] === "pending" && method === "DELETE") {
        const proposalId = decodeURIComponent(parts[3]);
        const dismissed = await repo.dismissProposal(idOrSlug, proposalId);
        sendJson(res, 200, { dismissed });
        return true;
      }

      if (parts.length === 3 && parts[2] === "bundle" && method === "GET") {
        const state = await repo.getState(idOrSlug);
        if (!state) {
          sendJson(res, 404, { error: `Space not found: ${idOrSlug}` });
          return true;
        }
        const { ContextBundleService } = await import("../services/ContextBundleService.js");
        const scopeParam = (url.searchParams.get("scope") ?? "ai") as
          | "personal"
          | "human_share"
          | "ai"
          | "device_transfer";
        const sinceRaw = url.searchParams.get("sinceRevision");
        const sinceRevision = sinceRaw !== null ? Number(sinceRaw) : undefined;
        const compiled = new ContextBundleService().compile(state, {
          scope: scopeParam,
          sinceRevision:
            sinceRevision !== undefined && Number.isInteger(sinceRevision)
              ? sinceRevision
              : undefined,
        });
        sendJson(res, 200, compiled);
        return true;
      }
    }

    sendJson(res, 404, { error: `Unknown v2 route: ${method} ${url.pathname}` });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("Revision conflict")
      ? 409
      : message.includes("not found")
        ? 404
        : 400;
    sendJson(res, status, { error: message });
    return true;
  }
}
