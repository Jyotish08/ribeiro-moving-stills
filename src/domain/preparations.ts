import { getActiveDecisions } from "./decisions.js";
import { isRequirementSatisfied } from "./requirements.js";
import {
  createDomainId,
  type HandoffSnapshot,
  type HandoffSnapshotItem,
  type Preparation,
  type WorkspaceState,
} from "./types.js";

export interface ResolvedPreparation {
  items: HandoffSnapshotItem[];
  excludedCount: number;
  missingRequirements: string[];
  markdown: string;
}

export function resolvePreparation(
  state: WorkspaceState,
  prep: Preparation,
): ResolvedPreparation {
  const momentById = new Map(state.moments.map((m) => [m.id, m]));
  const familyById = new Map(state.versionFamilies.map((f) => [f.id, f]));
  const selectionById = new Map(state.selections.map((s) => [s.id, s]));
  const activeDecisions = getActiveDecisions(state.decisions, {
    includePrivate: !prep.excludePrivate,
    includeCold: false,
  });
  const decisionById = new Map(state.decisions.map((d) => [d.id, d]));

  const items: HandoffSnapshotItem[] = [];
  let excludedCount = 0;

  for (const ref of prep.items) {
    if (ref.kind === "fixed_moment") {
      const m = momentById.get(ref.targetId);
      if (!m) {
        items.push({
          refId: ref.id,
          kind: ref.kind,
          resolvedId: ref.targetId,
          summary: ref.label || `Missing item (${ref.targetId})`,
          visibility: "evidence_allowed",
          delivery: "reference_only",
          status: "missing",
          warning: "This fixed original item is no longer present.",
        });
        continue;
      }
      if (prep.excludePrivate && m.visibility === "private") {
        excludedCount++;
        continue;
      }
      const family = m.versionFamilyId ? familyById.get(m.versionFamilyId) : undefined;
      const isReplaced = Boolean(family?.currentMomentId && family.currentMomentId !== m.id);
      items.push({
        refId: ref.id,
        kind: ref.kind,
        resolvedId: m.id,
        title: m.title || m.originalFilename,
        summary: m.body || m.originalContext.note || m.title || m.originalFilename || m.kind,
        assetHash: m.assetHash,
        mimeType: m.mimeType,
        visibility: m.visibility,
        delivery: m.assetHash ? "file_attached" : "excerpt_included",
        status: isReplaced ? "replaced" : "included",
        ...(isReplaced
          ? { warning: "A newer approved version exists, but this setup stays pinned to the original." }
          : {}),
      });
    } else if (ref.kind === "current_version") {
      const family = familyById.get(ref.versionFamilyId || ref.targetId);
      const targetId = family?.currentMomentId ?? ref.targetId;
      const m = momentById.get(targetId);
      if (!m) {
        items.push({
          refId: ref.id,
          kind: ref.kind,
          resolvedId: targetId,
          summary: ref.label || `Missing current version (${targetId})`,
          visibility: "evidence_allowed",
          delivery: "reference_only",
          status: "missing",
          warning: "No approved current version is available for this group.",
        });
        continue;
      }
      if (prep.excludePrivate && m.visibility === "private") {
        excludedCount++;
        continue;
      }
      items.push({
        refId: ref.id,
        kind: ref.kind,
        resolvedId: m.id,
        title: m.title || m.originalFilename,
        summary: m.body || m.originalContext.note || m.title || m.originalFilename || m.kind,
        assetHash: m.assetHash,
        mimeType: m.mimeType,
        visibility: m.visibility,
        delivery: m.assetHash ? "file_attached" : "excerpt_included",
        status: "included",
      });
    } else if (ref.kind === "selection") {
      const sel = selectionById.get(ref.targetId);
      if (!sel) {
        items.push({
          refId: ref.id,
          kind: ref.kind,
          resolvedId: ref.targetId,
          summary: ref.label || `Missing selection (${ref.targetId})`,
          visibility: "evidence_allowed",
          delivery: "reference_only",
          status: "missing",
        });
        continue;
      }
      if (prep.excludePrivate && sel.visibility === "private") {
        excludedCount++;
        continue;
      }
      items.push({
        refId: ref.id,
        kind: ref.kind,
        resolvedId: sel.id,
        title: sel.label,
        summary: sel.excerpt || sel.label || "Selected excerpt",
        assetHash: sel.assetHash,
        visibility: sel.visibility,
        delivery: "excerpt_included",
        status: "included",
      });
    } else if (ref.kind === "decision") {
      const d = decisionById.get(ref.targetId);
      if (!d || (prep.excludeSuperseded && (d.withdrawn || !activeDecisions.some((a) => a.id === d.id)))) {
        excludedCount++;
        continue;
      }
      if (prep.excludePrivate && d.visibility === "private") {
        excludedCount++;
        continue;
      }
      items.push({
        refId: ref.id,
        kind: ref.kind,
        resolvedId: d.id,
        title: d.code,
        summary: d.state === "rejected" ? `${d.text} — Reason: ${d.reason ?? ""}` : d.text,
        visibility: d.visibility,
        delivery: "excerpt_included",
        status: "included",
      });
    }
  }

  // Count any private/superseded decisions filtered out automatically
  if (prep.includeDecisions) {
    for (const d of activeDecisions) {
      if (items.some((i) => i.resolvedId === d.id)) continue;
      items.push({
        refId: d.id,
        kind: "decision",
        resolvedId: d.id,
        title: d.code,
        summary: d.state === "rejected" ? `${d.text} — Reason: ${d.reason ?? ""}` : d.text,
        visibility: d.visibility,
        delivery: "excerpt_included",
        status: "included",
      });
    }
    excludedCount += Math.max(0, state.decisions.length - activeDecisions.length);
  }

  const availableIds = new Set(
    items.filter((i) => i.status !== "missing").map((i) => i.resolvedId),
  );
  const missingRequirements = prep.requirements
    .filter((r) => !isRequirementSatisfied(r, availableIds))
    .map((r) => r.label);

  const lines: string[] = [
    `# ${prep.name}`,
    `Space: ${state.context.name} | Revision: ${state.context.revision}`,
  ];
  if (prep.objective?.trim()) {
    lines.push("", "## Objective", prep.objective.trim());
  }
  const included = items.filter((i) => i.status !== "missing");
  if (included.length > 0) {
    lines.push("", "## Included Materials & Notes");
    for (const item of included) {
      lines.push(`- ${item.title ? `**${item.title}**: ` : ""}${item.summary}`);
    }
  }
  if (missingRequirements.length > 0) {
    lines.push("", "## Missing Checklist Items");
    for (const label of missingRequirements) {
      lines.push(`- [ ] ${label}`);
    }
  }

  return {
    items,
    excludedCount,
    missingRequirements,
    markdown: `${lines.join("\n")}\n`,
  };
}

export function buildHandoffSnapshot(
  state: WorkspaceState,
  prep: Preparation,
  now = new Date().toISOString(),
): HandoffSnapshot {
  const resolved = resolvePreparation(state, prep);
  const snapshot: HandoffSnapshot = {
    id: createDomainId("snap"),
    contextId: state.context.id,
    preparationId: prep.id,
    contextRevision: state.context.revision,
    title: prep.name,
    objective: prep.objective,
    createdAt: now,
    finalized: true,
    markdown: resolved.markdown,
    items: Object.freeze(resolved.items.map((i) => Object.freeze({ ...i }))) as HandoffSnapshotItem[],
    excludedCount: resolved.excludedCount,
    missingRequirements: Object.freeze([...resolved.missingRequirements]) as string[],
  };
  return Object.freeze(snapshot);
}
