import { getActiveDecisions } from "./decisions.js";
import type {
  Context,
  LedgerEntry,
  WorkspaceCommit,
  WorkspaceState,
} from "./types.js";

export function applyCommitToState(
  prev: WorkspaceState | null,
  commit: WorkspaceCommit,
): WorkspaceState {
  let state: WorkspaceState | null = prev
    ? {
        context: { ...prev.context },
        assets: { ...prev.assets },
        moments: [...prev.moments],
        selections: [...prev.selections],
        versionFamilies: [...prev.versionFamilies],
        decisions: [...prev.decisions],
        preparations: [...prev.preparations],
        snapshots: [...prev.snapshots],
      }
    : null;

  for (const event of commit.events) {
    switch (event.type) {
      case "context.created":
        state = {
          context: { ...event.context, revision: commit.revision },
          assets: {},
          moments: [],
          selections: [],
          versionFamilies: [],
          decisions: [],
          preparations: [],
          snapshots: [],
        };
        break;
      case "context.updated":
        if (!state) throw new Error("Cannot update context before context.created.");
        state.context = {
          ...state.context,
          ...event.patch,
          updatedAt: commit.createdAt,
        };
        break;
      case "asset.registered":
        if (!state) throw new Error("Cannot register asset before context.created.");
        state.assets[event.asset.hash] = event.asset;
        break;
      case "moment.added":
        if (!state) throw new Error("Cannot add moment before context.created.");
        if (!state.moments.some((m) => m.id === event.moment.id)) {
          state.moments.push(event.moment);
        }
        break;
      case "moment.updated":
        if (!state) throw new Error("Cannot update moment before context.created.");
        state.moments = state.moments.map((m) =>
          m.id === event.momentId ? { ...m, ...event.patch, updatedAt: commit.createdAt } : m,
        );
        break;
      case "selection.added":
        if (!state) throw new Error("Cannot add selection before context.created.");
        if (!state.selections.some((s) => s.id === event.selection.id)) {
          state.selections.push(event.selection);
        }
        break;
      case "versionFamily.upserted": {
        if (!state) throw new Error("Cannot upsert version family before context.created.");
        const idx = state.versionFamilies.findIndex((f) => f.id === event.family.id);
        if (idx === -1) state.versionFamilies.push(event.family);
        else state.versionFamilies[idx] = event.family;
        break;
      }
      case "versionFamily.setCurrent":
        if (!state) throw new Error("Cannot update version family before context.created.");
        state.versionFamilies = state.versionFamilies.map((f) =>
          f.id === event.familyId
            ? {
                ...f,
                currentMomentId: event.momentId,
                memberMomentIds: f.memberMomentIds.includes(event.momentId)
                  ? f.memberMomentIds
                  : [...f.memberMomentIds, event.momentId],
                updatedAt: commit.createdAt,
              }
            : f,
        );
        break;
      case "decision.added":
        if (!state) throw new Error("Cannot add decision before context.created.");
        if (!state.decisions.some((d) => d.id === event.entry.id)) {
          state.decisions.push({ ...event.entry, revision: commit.revision });
        }
        break;
      case "decision.withdrawn": {
        if (!state) throw new Error("Cannot withdraw decision before context.created.");
        const needle = event.entryIdOrCode.toUpperCase();
        state.decisions = state.decisions.map((d) =>
          d.id.toUpperCase() === needle || d.code.toUpperCase() === needle
            ? {
                ...d,
                withdrawn: true,
                withdrawnAt: event.withdrawnAt,
                revision: commit.revision,
                updatedAt: commit.createdAt,
              }
            : d,
        );
        break;
      }
      case "decision.reinstated": {
        if (!state) throw new Error("Cannot reinstate decision before context.created.");
        const needle = event.entryIdOrCode.toUpperCase();
        state.decisions = state.decisions.map((d) => {
          if (d.id.toUpperCase() !== needle && d.code.toUpperCase() !== needle) return d;
          const copy: LedgerEntry = { ...d, revision: commit.revision, updatedAt: commit.createdAt };
          delete copy.withdrawn;
          delete copy.withdrawnAt;
          return copy;
        });
        break;
      }
      case "preparation.upserted": {
        if (!state) throw new Error("Cannot upsert preparation before context.created.");
        const idx = state.preparations.findIndex((p) => p.id === event.preparation.id);
        if (idx === -1) state.preparations.push(event.preparation);
        else state.preparations[idx] = event.preparation;
        break;
      }
      case "snapshot.finalized":
        if (!state) throw new Error("Cannot finalize snapshot before context.created.");
        if (!state.snapshots.some((s) => s.id === event.snapshot.id)) {
          state.snapshots.push(event.snapshot);
        }
        break;
    }
  }

  if (!state) {
    throw new Error(`Commit ${commit.id} did not initialize a context.`);
  }
  state.context.revision = commit.revision;
  state.context.updatedAt = commit.createdAt;
  return state;
}

export function buildWorkspaceState(commits: WorkspaceCommit[]): WorkspaceState | null {
  if (commits.length === 0) return null;
  const sorted = [...commits].sort((a, b) => a.revision - b.revision);
  let state: WorkspaceState | null = null;
  for (const commit of sorted) {
    state = applyCommitToState(state, commit);
  }
  return state;
}

function formatDecisionLine(d: LedgerEntry): string {
  const tags: string[] = [];
  if (d.required) tags.push("REQUIRED");
  if (d.decisionKey) tags.push(`key:${d.decisionKey}`);
  const prefix = tags.length > 0 ? `[${tags.join(" | ")}] ` : "";
  if (d.state === "rejected") {
    return `- [${d.code}] ${prefix}${d.text} — Reason: ${d.reason ?? "Not specified"}`;
  }
  if (d.state === "evidence") {
    const q = d.evidenceQuote ? ` — Excerpt: "${d.evidenceQuote}"` : "";
    return `- [${d.code}] ${prefix}(${d.delivery ?? "reference_only"}) ${d.text}${q}`;
  }
  return `- [${d.code}] ${prefix}${d.text}`;
}

export function buildQuickMarkdown(state: WorkspaceState): string {
  const active = getActiveDecisions(state.decisions, {
    includePrivate: false,
    includeCold: false,
  });
  const confirmed = active.filter((d) => d.state === "confirmed").slice(-7);
  const rejected = active.filter((d) => d.state === "rejected").slice(-5);
  const exploring = active.filter((d) => d.state === "exploring").slice(-3);
  const evidence = active.filter((d) => d.state === "evidence").slice(-3);

  const lines: string[] = [
    "# ARA CONTEXT BUNDLE",
    `Context: ${state.context.name} | ID: ${state.context.slug} | Revision: ${state.context.revision} | Mode: Quick`,
  ];
  if (state.context.objective) {
    lines.push("", "## OBJECTIVE", state.context.objective);
  }
  if (confirmed.length) lines.push("", "## CONFIRMED", ...confirmed.map(formatDecisionLine));
  if (rejected.length) lines.push("", "## REJECTED", ...rejected.map(formatDecisionLine));
  if (exploring.length) lines.push("", "## EXPLORING", ...exploring.map(formatDecisionLine));
  if (evidence.length) lines.push("", "## EVIDENCE", ...evidence.map(formatDecisionLine));
  return `${lines.join("\n")}\n`;
}

export function buildWorkingMarkdown(state: WorkspaceState): string {
  const active = getActiveDecisions(state.decisions, {
    includePrivate: false,
    includeCold: true,
  });
  const confirmed = active.filter((d) => d.state === "confirmed");
  const rejected = active.filter((d) => d.state === "rejected");
  const exploring = active.filter((d) => d.state === "exploring");
  const evidence = active.filter((d) => d.state === "evidence");

  const lines: string[] = [
    "# ARA WORKING CONTEXT",
    `Context: ${state.context.name} | ID: ${state.context.slug} | Revision: ${state.context.revision} | Mode: Working`,
    `Materials: ${state.moments.length} | Version groups: ${state.versionFamilies.length} | Saved setups: ${state.preparations.length}`,
  ];
  if (confirmed.length) lines.push("", "## CONFIRMED", ...confirmed.map(formatDecisionLine));
  if (rejected.length) lines.push("", "## REJECTED", ...rejected.map(formatDecisionLine));
  if (exploring.length) lines.push("", "## EXPLORING", ...exploring.map(formatDecisionLine));
  if (evidence.length) lines.push("", "## EVIDENCE", ...evidence.map(formatDecisionLine));
  return `${lines.join("\n")}\n`;
}

export function buildLegacyDecisionsJsonl(state: WorkspaceState): string {
  if (state.decisions.length === 0) return "";
  return `${state.decisions
    .map((d) =>
      JSON.stringify({
        id: d.code,
        contextId: d.contextId,
        state: d.state,
        text: d.text,
        ...(d.reason ? { reason: d.reason } : {}),
        ...(d.evidenceQuote ? { evidenceQuote: d.evidenceQuote } : {}),
        ...(d.delivery ? { delivery: d.delivery } : {}),
        ...(d.supersedes ? { supersedes: d.supersedes } : {}),
        ...(d.cold !== undefined ? { cold: d.cold } : {}),
        ...(d.required ? { required: true } : {}),
        ...(d.decisionKey ? { decisionKey: d.decisionKey } : {}),
        ...(d.structuredValue ? { structuredValue: d.structuredValue } : {}),
        origin: d.source.kind === "migration" ? "imported" : d.source.kind,
        ...(d.source.ref ? { sourceRef: d.source.ref } : {}),
        ...(d.source.approvedAt ? { approvedAt: d.source.approvedAt } : {}),
        ...(d.source.excerptVerified !== undefined
          ? { excerptVerified: d.source.excerptVerified }
          : {}),
        disclosure:
          d.visibility === "private"
            ? "private"
            : d.visibility === "evidence_allowed"
              ? "evidence_on_request"
              : "bundle_eligible",
        ...(d.withdrawn ? { withdrawn: true } : {}),
        ...(d.withdrawnAt ? { withdrawnAt: d.withdrawnAt } : {}),
        createdAt: d.createdAt,
        revision: d.revision,
      }),
    )
    .join("\n")}\n`;
}

export interface ProjectedFiles {
  contextJson: Context;
  decisionsJsonl: string;
  currentMd: string;
  workingMd: string;
  derivedState: WorkspaceState;
}

export function buildAllProjections(state: WorkspaceState): ProjectedFiles {
  return {
    contextJson: state.context,
    decisionsJsonl: buildLegacyDecisionsJsonl(state),
    currentMd: buildQuickMarkdown(state),
    workingMd: buildWorkingMarkdown(state),
    derivedState: state,
  };
}
