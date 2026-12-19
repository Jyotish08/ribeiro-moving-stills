import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getActiveDecisions } from "../domain/decisions.js";
import { ContextBundleService } from "../services/ContextBundleService.js";
import { ProposalService } from "../services/ProposalService.js";
import { FileRepository } from "../storage/FileRepository.js";
import {
  filterSelectionsForMcpEvidence,
  isSpaceAuthorized,
  type McpAuthConfig,
} from "./disclosure.js";

function textResult(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

const ledgerStateSchema = z.enum(["confirmed", "rejected", "exploring", "evidence"]);
const evidenceDeliverySchema = z.enum(["excerpt_included", "file_attached", "reference_only"]);

const updateItemSchema = z.object({
  state: ledgerStateSchema,
  text: z.string().min(1),
  reason: z.string().optional(),
  evidenceQuote: z.string().optional(),
  delivery: evidenceDeliverySchema.optional(),
  supersedes: z.string().optional(),
  required: z.boolean().optional(),
  decisionKey: z.string().optional(),
  structuredValue: z.string().optional(),
  sourceRef: z.string().optional(),
  relatedMomentIds: z.array(z.string()).optional(),
});

/**
 * Registers the Phase 3 hardened MCP tool surface backed directly by
 * shared `FileRepository`, `ContextBundleService`, and `ProposalService`.
 */
export function registerAraMcpTools(
  server: McpServer,
  repo: FileRepository,
  config: McpAuthConfig,
  clientLabel = "mcp-client",
): void {
  const bundleService = new ContextBundleService();
  const proposalService = new ProposalService(repo);

  server.tool(
    "ara_list_contexts",
    "List authorized ARA Spaces with revision, active entry count, and pending proposal count.",
    {},
    async () => {
      const all = await repo.listContexts();
      const authorized = all.filter((c) => isSpaceAuthorized(c, config.allowedContexts));
      const contexts = await Promise.all(
        authorized.map(async (ctx) => {
          const [state, pending] = await Promise.all([
            repo.getState(ctx.id),
            repo.listPending(ctx.id),
          ]);
          const active = state
            ? getActiveDecisions(state.decisions, { includePrivate: false, includeCold: false })
            : [];
          return {
            id: ctx.id,
            slug: ctx.slug,
            name: ctx.name,
            revision: ctx.revision,
            activeEntries: active.length,
            pendingCount: pending.length,
          };
        }),
      );
      return textResult({ contexts });
    },
  );

  server.tool(
    "ara_create_context",
    "Create a new ARA Space. Disabled by default for AI connectors; requires explicit local opt-in and user confirmation.",
    {
      name: z.string().min(1),
      objective: z.string().optional(),
      userConfirmed: z.boolean().default(false),
    },
    async ({ name, objective, userConfirmed }) => {
      if (!config.allowCreateContext || !userConfirmed) {
        return textResult({
          error:
            "Creating Spaces via MCP is disabled by default. Create Spaces in the ARA UI or enable ARA_ALLOW_MCP_CREATE_CONTEXT=true with userConfirmed: true.",
        });
      }
      const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "space"}-${Date.now().toString(36).slice(-4)}`;
      const now = new Date().toISOString();
      const id = `ctx-${Date.now().toString(36)}`;
      const res = await repo.commit({
        contextId: id,
        expectedRevision: 0,
        author: "user",
        summary: `Created space "${name}" via opted-in MCP`,
        events: [
          {
            type: "context.created",
            context: {
              id,
              schemaVersion: 2,
              slug,
              name,
              objective,
              revision: 0,
              visibility: "summary_allowed",
              createdAt: now,
              updatedAt: now,
            },
          },
        ],
      });
      return textResult({ context: res.state.context });
    },
  );

  server.tool(
    "ara_get_bundle",
    "Read the disclosure-scoped context bundle or valid revision delta (`sinceRevision`), including coverage metadata and evidence delivery states.",
    {
      context: z.string().min(1),
      sinceRevision: z.number().int().min(0).optional(),
      maxTokens: z.number().int().min(200).max(8000).optional(),
    },
    async ({ context: contextRef, sinceRevision, maxTokens }) => {
      const state = await repo.getState(contextRef);
      if (!state || !isSpaceAuthorized(state.context, config.allowedContexts)) {
        return textResult({ error: `Space not found or not authorized: ${contextRef}` });
      }
      const compiled = bundleService.compile(state, {
        scope: "ai",
        recipientKind: "ai_mcp",
        recipientLabel: clientLabel,
        sinceRevision,
        maxTokens,
      });
      return textResult({
        markdown: compiled.markdown,
        meta: {
          contextId: compiled.contextId,
          slug: compiled.contextSlug,
          revision: compiled.revisionRef.revision,
          isDelta: compiled.isDelta,
          isFallbackFull: compiled.isFallbackFull,
          estimatedTokens: compiled.estimatedTokens,
          completeForRequiredConstraints: compiled.completeForRequiredConstraints,
          missingRequiredCount: compiled.missingRequiredEntryIds.length,
          excludedPrivateCount: compiled.excludedPrivateEntryIds.length,
          unresolvedConflictIds: compiled.unresolvedConflictIds,
          evidenceDeliveryStates: compiled.evidenceDeliveryStates,
          receiptId: compiled.receipt.id,
        },
      });
    },
  );

  server.tool(
    "ara_get_evidence",
    "Retrieve explicitly `evidence_allowed` supporting material and selections without exposing private or unrelated archive records.",
    {
      context: z.string().min(1),
      selectionId: z.string().optional(),
      entryId: z.string().optional(),
    },
    async ({ context: contextRef, selectionId, entryId }) => {
      const state = await repo.getState(contextRef);
      if (!state || !isSpaceAuthorized(state.context, config.allowedContexts)) {
        return textResult({ error: `Space not found or not authorized: ${contextRef}` });
      }

      const allowedSelections = filterSelectionsForMcpEvidence(state.selections);
      if (selectionId) {
        const match = allowedSelections.find((s) => s.id === selectionId);
        if (!match) {
          return textResult({
            error: `Selection not found or withheld by disclosure policy: ${selectionId}`,
          });
        }
        return textResult({ selection: match });
      }

      if (entryId) {
        const entry = state.decisions.find(
          (d) =>
            !d.withdrawn &&
            d.visibility === "evidence_allowed" &&
            (d.id === entryId || d.code.toUpperCase() === entryId.toUpperCase()),
        );
        if (!entry) {
          return textResult({
            error: `Evidence entry not found or withheld by disclosure policy: ${entryId}`,
          });
        }
        return textResult({
          entry,
          note:
            entry.delivery === "reference_only"
              ? "Original file is not attached; ask the user to supply it directly if needed."
              : undefined,
        });
      }

      return textResult({
        selections: allowedSelections,
        evidenceEntries: state.decisions.filter(
          (d) => !d.withdrawn && d.state === "evidence" && d.visibility === "evidence_allowed",
        ),
      });
    },
  );

  server.tool(
    "ara_assess_updates",
    "Classify proposed updates (ADD / SUPERSEDE / CHECK / duplicate) and stage non-duplicates persistently into pending.jsonl for human review.",
    {
      context: z.string().min(1),
      updates: z.array(updateItemSchema).min(1),
      basedOnRevision: z.number().int().min(0).optional(),
    },
    async ({ context: contextRef, updates, basedOnRevision }) => {
      const state = await repo.getState(contextRef);
      if (!state || !isSpaceAuthorized(state.context, config.allowedContexts)) {
        return textResult({ error: `Space not found or not authorized: ${contextRef}` });
      }

      const stagedIds: string[] = [];
      let duplicatesSkipped = 0;

      for (const u of updates) {
        const fingerprint = `${u.state}|${u.text.toLowerCase().trim()}|${u.decisionKey ?? ""}|${u.supersedes ?? ""}`;
        const existingPending = await repo.listPending(state.context.id);
        if (existingPending.some((p) => p.fingerprint === fingerprint)) {
          duplicatesSkipped++;
          continue;
        }
        const proposal = await proposalService.stageProposal(state.context.id, {
          fingerprint,
          state: u.state,
          text: u.text,
          reason: u.reason,
          evidenceQuote: u.evidenceQuote,
          delivery: u.delivery,
          supersedes: u.supersedes,
          required: u.required,
          decisionKey: u.decisionKey,
          structuredValue: u.structuredValue,
          relatedMomentIds: u.relatedMomentIds,
          sourceRef: u.sourceRef,
          sourceActor: clientLabel,
          basedOnRevision: basedOnRevision ?? state.context.revision,
        });
        stagedIds.push(proposal.id);
      }

      return textResult({
        context: state.context.slug,
        currentRevision: state.context.revision,
        stagedCount: stagedIds.length,
        duplicatesSkipped,
        pendingIds: stagedIds,
        authorityNote:
          "Staged for human review only. AI connectors cannot commit or approve their own proposals.",
      });
    },
  );

  server.tool(
    "ara_get_pending",
    "Return authorized pending proposals currently waiting for human approval.",
    { context: z.string().min(1) },
    async ({ context: contextRef }) => {
      const state = await repo.getState(contextRef);
      if (!state || !isSpaceAuthorized(state.context, config.allowedContexts)) {
        return textResult({ error: `Space not found or not authorized: ${contextRef}` });
      }
      const reassessed = await proposalService.listReassessedProposals(state.context.id);
      return textResult({
        context: state.context.slug,
        currentRevision: state.context.revision,
        pendingCount: reassessed.length,
        pending: reassessed,
      });
    },
  );

  server.tool(
    "ara_commit_updates",
    "Human-controlled approval gate. Remote/AI auto-commits are blocked by default; requires explicit local opt-in (ARA_ALLOW_LOCAL_MCP_COMMIT=true) and userConfirmed: true.",
    {
      context: z.string().min(1),
      pendingId: z.string().min(1),
      userConfirmed: z.boolean().default(false),
    },
    async ({ context: contextRef, pendingId, userConfirmed }) => {
      if (!config.allowLocalDirectCommit || !userConfirmed) {
        return textResult({
          error:
            "Blocked: AI connectors cannot commit updates autonomously. Please approve this proposal in the ARA Web UI Proposal Review screen.",
          actionRequired: "human_approval_in_ui",
        });
      }
      const state = await repo.getState(contextRef);
      if (!state || !isSpaceAuthorized(state.context, config.allowedContexts)) {
        return textResult({ error: `Space not found or not authorized: ${contextRef}` });
      }
      const updated = await proposalService.approveProposalAsHuman(state.context.id, pendingId, {
        actor: "human",
      });
      return textResult({ ok: true, revision: updated.context.revision });
    },
  );

  server.tool(
    "ara_withdraw_entry",
    "Human-controlled withdrawal gate. Remote/AI autonomous withdrawals are blocked by default; requires explicit local opt-in and userConfirmed: true.",
    {
      context: z.string().min(1),
      entryIdOrCode: z.string().min(1),
      userConfirmed: z.boolean().default(false),
    },
    async ({ context: contextRef, entryIdOrCode, userConfirmed }) => {
      if (!config.allowLocalDirectCommit || !userConfirmed) {
        return textResult({
          error:
            "Blocked: AI connectors cannot withdraw authoritative entries autonomously. Withdraw this entry in the ARA Web UI.",
          actionRequired: "human_approval_in_ui",
        });
      }
      const state = await repo.getState(contextRef);
      if (!state || !isSpaceAuthorized(state.context, config.allowedContexts)) {
        return textResult({ error: `Space not found or not authorized: ${contextRef}` });
      }
      const res = await repo.commit({
        contextId: state.context.id,
        expectedRevision: state.context.revision,
        author: "user",
        summary: `Withdrew ${entryIdOrCode}`,
        events: [
          {
            type: "decision.withdrawn",
            entryIdOrCode,
            withdrawnAt: new Date().toISOString(),
          },
        ],
      });
      return textResult({ ok: true, revision: res.state.context.revision });
    },
  );
}
