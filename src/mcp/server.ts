import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { compileBundle, compileDelta, getActiveEntries } from '../lib/memory/compiler.js';
import { DraftUpdateItem, classifyDiffItems } from '../lib/memory/pullback.js';
import { NewEntryInput } from '../lib/memory/types.js';
import { FileStorageAdapter } from './fileStore.js';
import { localAppService } from '../server/localApp.js';
import { assertSafeHttpBind, loadMcpAuthConfig } from './disclosure.js';
import { acquireWriterLock } from './stdio.js';

const store = new FileStorageAdapter();

const MCP_TOKEN =
  process.env.ARA_MCP_TOKEN?.trim() || process.env.ARA_API_TOKEN?.trim() || '';
const ADMIN_TOKEN = process.env.ARA_ADMIN_TOKEN?.trim() || '';
const ALLOWED_ORIGINS = (process.env.ARA_ALLOWED_ORIGINS?.trim() || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALLOWED_CONTEXTS = (process.env.ARA_ALLOWED_CONTEXTS?.trim() || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const LOCAL_DEFAULT_ORIGINS = [
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function isContextAllowed(slug: string): boolean {
  if (ALLOWED_CONTEXTS.length === 0) return true;
  return ALLOWED_CONTEXTS.includes(slug.toLowerCase());
}

const ledgerStateSchema = z.enum(['confirmed', 'rejected', 'exploring', 'evidence']);
const evidenceDeliverySchema = z.enum(['excerpt_included', 'file_attached', 'reference_only']);

const evidenceRefSchema = z.object({
  momentId: z.string().min(1),
  title: z.string().optional(),
  delivery: evidenceDeliverySchema,
  note: z.string().optional(),
});

const updateItemSchema = z.object({
  state: ledgerStateSchema,
  text: z.string().min(1),
  reason: z.string().optional(),
  evidenceQuote: z.string().optional(),
  delivery: evidenceDeliverySchema.optional(),
  supersedes: z.string().optional(),
  cold: z.boolean().optional(),
  required: z.boolean().optional(),
  decisionKey: z.string().optional(),
  structuredValue: z.string().optional(),
  sourceRef: z.string().optional(),
  momentIds: z.array(z.string().min(1)).optional(),
  evidenceRefs: z.array(evidenceRefSchema).optional(),
});

function textResult(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function getBearerToken(req: IncomingMessage): string {
  const auth = req.headers.authorization ?? '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function isLoopbackRequest(req: IncomingMessage): boolean {
  if (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']) {
    return false;
  }
  const addr = req.socket.remoteAddress ?? '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isOriginAllowed(origin: string | undefined, isAdminRoute: boolean): boolean {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (LOCAL_DEFAULT_ORIGINS.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (!isAdminRoute && ALLOWED_ORIGINS.length === 0) return true;
  return false;
}

function applyCors(req: IncomingMessage, res: ServerResponse, isAdminRoute: boolean) {
  const origin = req.headers.origin;
  if (isAdminRoute) {
    if (origin && isOriginAllowed(origin, true)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
  } else if (origin && isOriginAllowed(origin, false)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, mcp-session-id, mcp-protocol-version',
  );
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

/**
 * AI-facing MCP server.
 * AUTHORITY BOUNDARY:
 *   - Allowed: list authorized contexts, read approved bundles/deltas/evidence,
 *     assess & stage proposals (non-authoritative), view pending proposals.
 *   - Disallowed (human-only via local /api/memory/*): approve/commit decisions,
 *     supersede or withdraw authoritative entries, delete contexts, change policy.
 */
function createMcpServer(clientLabel = 'mcp-client') {
  const server = new McpServer({
    name: 'ara-memory',
    version: '0.3.0',
  });

  server.tool(
    'ara_list_contexts',
    'List authorized ARA memory contexts with revision, active entry count, and pending proposal count.',
    {},
    async () => {
      const contexts = (await store.listContexts()).filter((c) => isContextAllowed(c.slug));
      const summaries = await Promise.all(
        contexts.map(async (ctx) => {
          const [entries, pending] = await Promise.all([
            store.getEntries(ctx.slug),
            store.getPending(ctx.slug),
          ]);
          const active = getActiveEntries(entries, false, { includePrivate: false });
          return {
            ...ctx,
            totalEntries: entries.length,
            activeEntries: active.length,
            pendingCount: pending.length,
          };
        }),
      );
      return textResult({ contexts: summaries });
    },
  );

  server.tool(
    'ara_get_bundle',
    'Read the approved ARA context bundle in quick (750 tok), working (1800 tok), or handoff (1200 tok) mode. Pass sinceRevision to receive a compact delta since that revision. Automatically logs a local delivery receipt.',
    {
      context: z.string().min(1),
      mode: z.enum(['quick', 'working', 'handoff']).default('quick'),
      sinceRevision: z.number().int().min(0).optional(),
    },
    async ({ context: contextRef, mode, sinceRevision }) => {
      const ctx = await store.getContext(contextRef);
      if (!ctx || !isContextAllowed(ctx.slug)) {
        return textResult({ error: `Context not found or not authorized: ${contextRef}` });
      }
      const entries = await store.getEntries(ctx.slug);

      if (sinceRevision !== undefined) {
        const delta = compileDelta(ctx, entries, sinceRevision, mode);
        await store.recordDeliveryReceipt(ctx.slug, {
          client: clientLabel,
          revision: ctx.revision,
          mode: delta.isFallbackFull ? mode : 'delta',
          sinceRevision,
          includedIds: delta.added.map((e) => e.id),
          excludedCount: 0,
          requiredIncluded: delta.added.filter((e) => e.required).length,
          requiredTotal: entries.filter((e) => !e.withdrawn && e.required).length,
          conflictCount: 0,
          overBudget: false,
        });
        return textResult(
          `${delta.markdown}\n\n<!-- tokens: ${delta.tokens} | currentRevision: ${ctx.revision} | delta: ${!delta.isFallbackFull} -->`,
        );
      }

      const compiled = compileBundle(ctx, entries, mode);
      await store.recordDeliveryReceipt(ctx.slug, {
        client: clientLabel,
        revision: ctx.revision,
        mode,
        includedIds: compiled.includedEntries.map((e) => e.id),
        excludedCount: compiled.overflowEntries.length + compiled.coverage.privateExcluded,
        requiredIncluded: compiled.coverage.requiredIncluded,
        requiredTotal: compiled.coverage.requiredTotal,
        conflictCount: compiled.coverage.conflictCount,
        overBudget: compiled.overBudget,
      });

      return textResult(
        `${compiled.markdown}\n\n<!-- tokens: ${compiled.tokens}/${compiled.maxTokens} | included: ${compiled.includedEntries.length} | overflow: ${compiled.overflowEntries.length} | required: ${compiled.coverage.requiredIncluded}/${compiled.coverage.requiredTotal} | partial: ${compiled.coverage.isPartial} -->`,
      );
    },
  );

  server.tool(
    'ara_get_evidence',
    'Retrieve a specific approved, non-private supporting evidence entry or excerpt by ID.',
    {
      context: z.string().min(1),
      entryId: z.string().min(1),
    },
    async ({ context: contextRef, entryId }) => {
      const ctx = await store.getContext(contextRef);
      if (!ctx || !isContextAllowed(ctx.slug)) {
        return textResult({ error: `Context not found or not authorized: ${contextRef}` });
      }
      const entry = await store.getEvidenceById(ctx.slug, entryId);
      if (!entry) {
        return textResult({
          error: `Entry not found, withdrawn, or withheld by privacy policy: ${entryId}`,
        });
      }
      return textResult({
        context: ctx.slug,
        revision: ctx.revision,
        entry: {
          id: entry.id,
          state: entry.state,
          text: entry.text,
          delivery: entry.delivery,
          evidenceQuote: entry.evidenceQuote,
          origin: entry.origin,
          excerptVerified: entry.excerptVerified,
          sourceRef: entry.sourceRef,
          momentIds: entry.momentIds,
          evidenceRefs: entry.evidenceRefs,
          revision: entry.revision,
        },
        note:
          entry.delivery === 'reference_only'
            ? 'Original file is not attached; ask the user to supply it separately if needed.'
            : undefined,
      });
    },
  );

  server.tool(
    'ara_assess_updates',
    'Propose memory updates for human review. Runs the deterministic diff gate (duplicate, + ADD, ~ SUPERSEDE, ? CHECK/CONFLICT) and optionally stages non-duplicate proposals in pending.jsonl. AI proposals are NEVER committed automatically.',
    {
      context: z.string().min(1),
      updates: z.array(updateItemSchema).min(1),
      basedOnRevision: z.number().int().min(0).optional(),
      stage: z.boolean().default(true),
    },
    async ({ context: contextRef, updates, basedOnRevision, stage }) => {
      const ctx = await store.getContext(contextRef);
      if (!ctx || !isContextAllowed(ctx.slug)) {
        return textResult({ error: `Context not found or not authorized: ${contextRef}` });
      }
      const entries = await store.getEntries(ctx.slug);
      const active = getActiveEntries(entries, false, { includePrivate: false });

      const drafts: DraftUpdateItem[] = updates.map((u, idx) => ({
        tempId: `draft_${idx + 1}`,
        selected: true,
        state: u.state,
        text: u.text,
        origin: 'ai_proposal_approved',
        excerptVerified: false,
        basedOnRevision: basedOnRevision ?? ctx.revision,
        ...(u.reason ? { reason: u.reason } : {}),
        ...(u.evidenceQuote ? { evidenceQuote: u.evidenceQuote } : {}),
        ...(u.delivery ? { delivery: u.delivery } : {}),
        ...(u.supersedes ? { supersedes: u.supersedes } : {}),
        ...(u.required ? { required: true } : {}),
        ...(u.decisionKey ? { decisionKey: u.decisionKey } : {}),
        ...(u.structuredValue ? { structuredValue: u.structuredValue } : {}),
        ...(u.sourceRef ? { sourceRef: u.sourceRef } : {}),
      }));

      const classified = classifyDiffItems(drafts, active, 0.55, ctx.revision);
      const nonDuplicates = classified.filter((c) => c.bucket !== 'duplicate');

      let stagedResult: {
        stagedCount: number;
        duplicatesSkipped: number;
        pendingIds: string[];
      } | null = null;

      if (stage && nonDuplicates.length > 0) {
        const res = await store.stagePending(
          ctx.slug,
          nonDuplicates.map((c) => {
            const draftIdx = parseInt(c.item.tempId.replace('draft_', ''), 10) - 1;
            const rawUpdate = updates[draftIdx];
            return {
              state: c.item.state,
              text: c.item.text,
              reason: c.item.reason,
              evidenceQuote: c.item.evidenceQuote,
              delivery: c.item.delivery,
              supersedes: c.item.supersedes,
              required: c.item.required,
              decisionKey: c.item.decisionKey,
              structuredValue: c.item.structuredValue,
              sourceRef: c.item.sourceRef,
              momentIds: rawUpdate?.momentIds,
              evidenceRefs: rawUpdate?.evidenceRefs,
              origin: 'ai_proposal_approved',
              excerptVerified: false,
              basedOnRevision: c.item.basedOnRevision,
            };
          }),
          clientLabel,
        );
        stagedResult = {
          stagedCount: res.staged.length,
          duplicatesSkipped: res.duplicatesSkipped + (classified.length - nonDuplicates.length),
          pendingIds: res.staged.map((s) => s.pendingId),
        };
      }

      return textResult({
        context: ctx.slug,
        currentRevision: ctx.revision,
        basedOnRevision: basedOnRevision ?? ctx.revision,
        revisionMismatch: basedOnRevision !== undefined && basedOnRevision !== ctx.revision,
        summary: {
          add: classified.filter((c) => c.bucket === 'add').length,
          supersede: classified.filter((c) => c.bucket === 'supersede').length,
          conflict: classified.filter((c) => c.bucket === 'conflict').length,
          duplicate: classified.filter((c) => c.bucket === 'duplicate').length,
        },
        items: classified.map((c) => ({
          bucket: c.bucket,
          state: c.item.state,
          text: c.item.text,
          decisionKey: c.item.decisionKey,
          supersedes: c.item.supersedes,
          conflictReasons: c.conflictReasons,
          duplicateOf: c.duplicateEntry?.id,
          conflictWith: c.conflictEntry?.id,
        })),
        staged: stagedResult,
        authorityNote:
          'These items are proposals only. A human must approve them in the ARA Web UI before they become authoritative memory.',
      });
    },
  );

  server.tool(
    'ara_get_pending',
    'Inspect staged proposals currently awaiting human approval in pending.jsonl (read-only).',
    {
      context: z.string().min(1),
    },
    async ({ context: contextRef }) => {
      const ctx = await store.getContext(contextRef);
      if (!ctx || !isContextAllowed(ctx.slug)) {
        return textResult({ error: `Context not found or not authorized: ${contextRef}` });
      }
      const pending = await store.getPending(ctx.slug);
      return textResult({
        context: ctx.slug,
        currentRevision: ctx.revision,
        pendingCount: pending.length,
        pending,
      });
    },
  );

  return server;
}

/**
 * Human-controlled local API (/api/memory/*).
 * Enforces loopback-only access unless ARA_ADMIN_TOKEN (or ARA_MCP_TOKEN for non-loopback) is provided.
 */
async function handleMemoryApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const bearer = getBearerToken(req);
  const authorizedByAdminToken = Boolean(ADMIN_TOKEN && bearer === ADMIN_TOKEN);
  const authorizedByMcpToken = Boolean(MCP_TOKEN && bearer === MCP_TOKEN);
  const loopback = isLoopbackRequest(req);

  if (!loopback && !authorizedByAdminToken && !(authorizedByMcpToken && !ADMIN_TOKEN)) {
    sendJson(res, 403, {
      error:
        'Human memory API is restricted to localhost. Set ARA_ADMIN_TOKEN (or ARA_MCP_TOKEN) to authorize remote access.',
    });
    return;
  }

  // If a token is explicitly configured for remote/proxied admin calls and provided wrong token, reject.
  if (ADMIN_TOKEN && bearer && bearer !== ADMIN_TOKEN) {
    sendJson(res, 401, { error: 'Unauthorized. Invalid admin Bearer token.' });
    return;
  }

  // Strip prefix '/api/memory' -> remainder parts
  const parts = url.pathname.replace(/^\/api\/memory\/?/, '').split('/').filter(Boolean);
  const method = req.method ?? 'GET';

  try {
    // GET /api/memory/contexts
    if (parts.length === 1 && parts[0] === 'contexts' && method === 'GET') {
      const contexts = await store.listContexts();
      const enriched = await Promise.all(
        contexts.map(async (ctx) => {
          const [entries, pending] = await Promise.all([
            store.getEntries(ctx.slug),
            store.getPending(ctx.slug),
          ]);
          return {
            ...ctx,
            entryCount: entries.filter((e) => !e.withdrawn).length,
            pendingCount: pending.length,
          };
        }),
      );
      sendJson(res, 200, { contexts, summaries: enriched });
      return;
    }

    // POST /api/memory/contexts
    if (parts.length === 1 && parts[0] === 'contexts' && method === 'POST') {
      const body = await readJsonBody<{ name?: string; slug?: string; objective?: string }>(req);
      const context = await store.createContext(body.name ?? '', body.slug, body.objective);
      sendJson(res, 201, { context });
      return;
    }

    // POST /api/memory/import
    if (parts.length === 1 && parts[0] === 'import' && method === 'POST') {
      const body = await readJsonBody<{ jsonl?: string }>(req);
      const snapshot = await store.importJsonl(body.jsonl ?? '');
      sendJson(res, 201, snapshot);
      return;
    }

    // /api/memory/contexts/:slug/...
    if (parts.length >= 2 && parts[0] === 'contexts') {
      const slug = decodeURIComponent(parts[1]);

      // GET /api/memory/contexts/:slug
      if (parts.length === 2 && method === 'GET') {
        const context = await store.getContext(slug);
        if (!context) {
          sendJson(res, 404, { error: `Context not found: ${slug}` });
          return;
        }
        const [entries, pending, receipts] = await Promise.all([
          store.getEntries(context.slug),
          store.getPending(context.slug),
          store.getDeliveryReceipts(context.slug),
        ]);
        sendJson(res, 200, { context, entries, pending, receipts });
        return;
      }

      // PATCH /api/memory/contexts/:slug
      if (parts.length === 2 && method === 'PATCH') {
        const body = await readJsonBody<{ objective?: string }>(req);
        const context = await store.updateContextObjective(slug, body.objective);
        sendJson(res, 200, { context });
        return;
      }

      // DELETE /api/memory/contexts/:slug
      if (parts.length === 2 && method === 'DELETE') {
        await store.deleteContext(slug);
        sendJson(res, 200, { ok: true });
        return;
      }

      // GET /api/memory/contexts/:slug/entries
      if (parts.length === 3 && parts[2] === 'entries' && method === 'GET') {
        const entries = await store.getEntries(slug);
        sendJson(res, 200, { entries });
        return;
      }

      // POST /api/memory/contexts/:slug/entries
      if (parts.length === 3 && parts[2] === 'entries' && method === 'POST') {
        const body = await readJsonBody<{ inputs?: NewEntryInput[]; expectedRevision?: number }>(
          req,
        );
        const result = await store.appendEntries(slug, body.inputs ?? [], {
          expectedRevision: body.expectedRevision,
        });
        sendJson(res, 201, result);
        return;
      }

      // POST /api/memory/contexts/:slug/entries/:entryId/withdraw
      if (
        parts.length === 5 &&
        parts[2] === 'entries' &&
        parts[4] === 'withdraw' &&
        method === 'POST'
      ) {
        const entryId = decodeURIComponent(parts[3]);
        const result = await store.withdrawEntry(slug, entryId);
        sendJson(res, 200, result);
        return;
      }

      // POST /api/memory/contexts/:slug/entries/:entryId/reinstate
      if (
        parts.length === 5 &&
        parts[2] === 'entries' &&
        parts[4] === 'reinstate' &&
        method === 'POST'
      ) {
        const entryId = decodeURIComponent(parts[3]);
        const result = await store.reinstateEntry(slug, entryId);
        sendJson(res, 200, result);
        return;
      }

      // GET /api/memory/contexts/:slug/pending
      if (parts.length === 3 && parts[2] === 'pending' && method === 'GET') {
        const pending = await store.getPending(slug);
        sendJson(res, 200, { pending });
        return;
      }

      // POST /api/memory/contexts/:slug/pending/commit
      if (
        parts.length === 4 &&
        parts[2] === 'pending' &&
        parts[3] === 'commit' &&
        method === 'POST'
      ) {
        const body = await readJsonBody<{ pendingIds?: string[]; expectedRevision?: number }>(req);
        const result = await store.commitPending(slug, body.pendingIds, {
          expectedRevision: body.expectedRevision,
        });
        sendJson(res, 200, result);
        return;
      }

      // POST /api/memory/contexts/:slug/pending/reject
      if (
        parts.length === 4 &&
        parts[2] === 'pending' &&
        parts[3] === 'reject' &&
        method === 'POST'
      ) {
        const body = await readJsonBody<{ pendingIds?: string[] }>(req);
        const result = await store.rejectPending(slug, body.pendingIds ?? []);
        sendJson(res, 200, result);
        return;
      }

      // GET /api/memory/contexts/:slug/receipts
      if (parts.length === 3 && parts[2] === 'receipts' && method === 'GET') {
        const receipts = await store.getDeliveryReceipts(slug);
        sendJson(res, 200, { receipts });
        return;
      }

      // GET /api/memory/contexts/:slug/export
      if (parts.length === 3 && parts[2] === 'export' && method === 'GET') {
        const jsonl = await store.exportJsonl(slug);
        sendJson(res, 200, { jsonl });
        return;
      }
    }

    sendJson(res, 404, { error: `Unknown memory API route: ${method} ${url.pathname}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes('Revision conflict')
      ? 409
      : message.includes('not found')
        ? 404
        : 400;
    sendJson(res, status, { error: message });
  }
}

async function main() {
  const port = Number(process.env.PORT ?? 3333);
  const host = process.env.HOST ?? '127.0.0.1';

  const authConfig = loadMcpAuthConfig();
  assertSafeHttpBind(host, authConfig);
  const releaseLock = await acquireWriterLock(store.rootDir, 'http');
  process.on('SIGINT', () => {
    void releaseLock().finally(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    void releaseLock().finally(() => process.exit(0));
  });

  const httpServer = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${host}:${port}`}`);
    const isMemoryApi = url.pathname.startsWith('/api/memory');
    const isV2Api = url.pathname.startsWith('/api/v2');

    applyCors(req, res, isMemoryApi || isV2Api);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        name: 'ara-memory',
        version: '0.3.0',
        memoryDir: store.rootDir,
        mcpUrl: `http://${host}:${port}/mcp`,
        authRequired: Boolean(MCP_TOKEN),
        humanApiLocalOnly: !ADMIN_TOKEN,
      });
      return;
    }

    if (isV2Api) {
      const bearer = getBearerToken(req);
      const authorizedByAdminToken = Boolean(ADMIN_TOKEN && bearer === ADMIN_TOKEN);
      const authorizedByMcpToken = Boolean(MCP_TOKEN && bearer === MCP_TOKEN);
      if (!isLoopbackRequest(req) && !authorizedByAdminToken && !(authorizedByMcpToken && !ADMIN_TOKEN)) {
        sendJson(res, 403, { error: 'Connected storage API is restricted to localhost unless authorized.' });
        return;
      }
      await localAppService.handleRequest(req, res, url);
      return;
    }

    if (isMemoryApi) {
      await handleMemoryApi(req, res, url);
      return;
    }

    if (url.pathname !== '/mcp') {
      sendJson(res, 404, { error: 'Not found. Use POST /mcp, GET /health, or local /api/memory/*' });
      return;
    }

    if (MCP_TOKEN && getBearerToken(req) !== MCP_TOKEN) {
      res.writeHead(401, {
        'Content-Type': 'application/json',
        'WWW-Authenticate': 'Bearer realm="ara-memory"',
      });
      res.end(JSON.stringify({ error: 'Unauthorized. Valid Bearer token required.' }));
      return;
    }

    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json', Allow: 'POST, OPTIONS' });
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Method not allowed. Use POST /mcp.' },
          id: null,
        }),
      );
      return;
    }

    if (!isLoopbackRequest(req) && !MCP_TOKEN) {
      console.error(
        '[ARA MCP WARNING] Proxied/non-loopback request received on /mcp without ARA_MCP_TOKEN configured.',
      );
    }

    try {
      const clientLabel =
        (typeof req.headers['user-agent'] === 'string' && req.headers['user-agent'].slice(0, 64)) ||
        'mcp-client';
      const server = createMcpServer(clientLabel);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on('close', () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      console.error('Error handling MCP request:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error' });
      }
    }
  });

  httpServer.listen(port, host, () => {
    console.log(
      `ARA Memory v0.3.0 listening at http://${host}:${port} (MCP: /mcp [auth=${MCP_TOKEN ? 'ON' : 'OFF'}], Human API: /api/memory/* [localhost-only=${!ADMIN_TOKEN}], dir=${store.rootDir})`,
    );
  });
}

main().catch((err) => {
  console.error('ARA MCP server failed to start:', err);
  process.exit(1);
});
