import { compareHandoffs, type HandoffDiff } from "../domain/compareHandoffs";
import { buildHandoffSnapshot } from "../domain/preparations";
import type { HandoffSnapshot, Id, Preparation, WorkspaceState } from "../domain/types";
import type { MemoryRepository } from "../storage/MemoryRepository";

export type HandoffShareMode = "changes_only" | "everything";

export interface AssembledHandoffPackage {
  mode: HandoffShareMode;
  snapshot: HandoffSnapshot;
  previousSnapshot?: HandoffSnapshot;
  diff?: HandoffDiff;
  coverNote: string;
  markdown: string;
}

/**
 * Generates difference-only handoffs ("Share changes only" vs. "Share everything")
 * and assembles factual plain-text cover notes strictly from recorded decisions
 * and changes — never inventing claims about uninspected media contents.
 */
export class HandoffService {
  constructor(private readonly repo: MemoryRepository) {}

  /**
   * Builds a strictly factual cover note grounded only in recorded snapshot items and diffs.
   */
  assembleCoverNote(
    snapshot: HandoffSnapshot,
    diff?: HandoffDiff,
    mode: HandoffShareMode = "everything",
  ): string {
    const lines: string[] = [];

    if (mode === "changes_only" && diff) {
      lines.push(
        `Changes since revision ${diff.previousRevision} (now revision ${diff.currentRevision}):`,
      );
      if (
        diff.added.length === 0 &&
        diff.removed.length === 0 &&
        diff.changed.length === 0
      ) {
        lines.push("- No recorded changes since the previous snapshot.");
      } else {
        if (diff.added.length > 0) {
          lines.push(`- Added (${diff.added.length}): ${diff.added.map((i) => i.title || i.resolvedId).join(", ")}`);
        }
        if (diff.changed.length > 0) {
          lines.push(
            `- Updated (${diff.changed.length}): ${diff.changed.map((c) => `${c.current.title || c.current.resolvedId} (${c.reasons.join("; ")})`).join(", ")}`,
          );
        }
        if (diff.removed.length > 0) {
          lines.push(`- Removed (${diff.removed.length}): ${diff.removed.map((i) => i.title || i.resolvedId).join(", ")}`);
        }
        if (diff.changedDecisions.length > 0) {
          lines.push(`- Changed decisions: ${diff.changedDecisions.length}`);
        }
      }
      if (diff.unchanged.length > 0) {
        lines.push(`- Unchanged items omitted: ${diff.unchanged.length}`);
      }
    } else {
      lines.push(
        `Handoff: ${snapshot.title} (revision ${snapshot.contextRevision})`,
      );
      const includedCount = snapshot.items.filter((i) => i.status !== "missing").length;
      lines.push(`- Included recorded items: ${includedCount}`);
      if (snapshot.excludedCount > 0) {
        lines.push(`- Excluded private/superseded items: ${snapshot.excludedCount}`);
      }
      if (snapshot.missingRequirements.length > 0) {
        lines.push(`- Missing checklist items: ${snapshot.missingRequirements.join(", ")}`);
      }
    }

    lines.push(
      "Note: This summary only lists recorded metadata and decisions. Uninspected media contents are not inferred.",
    );

    return lines.join("\n");
  }

  /**
   * Renders a clean difference-only Markdown handoff document.
   */
  renderChangesMarkdown(snapshot: HandoffSnapshot, diff: HandoffDiff): string {
    const lines: string[] = [
      `# ${snapshot.title} — Changes Only`,
      `From revision ${diff.previousRevision} to revision ${diff.currentRevision}`,
      "",
    ];

    if (diff.added.length > 0) {
      lines.push("## Added");
      for (const item of diff.added) {
        lines.push(`- ${item.title ? `**${item.title}**: ` : ""}${item.summary}`);
      }
      lines.push("");
    }

    if (diff.changed.length > 0) {
      lines.push("## Changed");
      for (const change of diff.changed) {
        lines.push(
          `- ${change.current.title ? `**${change.current.title}**: ` : ""}${change.current.summary} _(${change.reasons.join("; ")})_`,
        );
      }
      lines.push("");
    }

    if (diff.removed.length > 0) {
      lines.push("## Removed");
      for (const item of diff.removed) {
        lines.push(`- ${item.title ? `**${item.title}**: ` : ""}${item.summary}`);
      }
      lines.push("");
    }

    if (diff.added.length === 0 && diff.changed.length === 0 && diff.removed.length === 0) {
      lines.push("No recorded changes since the previous snapshot.");
      lines.push("");
    }

    if (diff.unchanged.length > 0) {
      lines.push(`_${diff.unchanged.length} unchanged item(s) omitted._`);
    }

    return `${lines.join("\n")}\n`;
  }

  /**
   * Previews a handoff package (changes_only or everything) without mutating any frozen snapshot.
   */
  previewHandoff(
    state: WorkspaceState,
    preparation: Preparation,
    mode: HandoffShareMode = "everything",
  ): AssembledHandoffPackage {
    const snapshot = buildHandoffSnapshot(state, preparation);
    const previousSnapshot = preparation.lastSnapshotId
      ? state.snapshots.find((s) => s.id === preparation.lastSnapshotId)
      : [...state.snapshots]
          .filter((s) => s.preparationId === preparation.id)
          .sort((a, b) => b.contextRevision - a.contextRevision)[0];

    const diff = previousSnapshot ? compareHandoffs(previousSnapshot, snapshot) : undefined;
    const effectiveMode: HandoffShareMode = mode === "changes_only" && diff ? "changes_only" : "everything";
    const coverNote = this.assembleCoverNote(snapshot, diff, effectiveMode);
    const markdown =
      effectiveMode === "changes_only" && diff
        ? this.renderChangesMarkdown(snapshot, diff)
        : snapshot.markdown;

    return {
      mode: effectiveMode,
      snapshot,
      previousSnapshot,
      diff,
      coverNote,
      markdown,
    };
  }

  /**
   * Finalizes a new immutable HandoffSnapshot and updates the preparation's `lastSnapshotId`
   * pointer without ever mutating earlier snapshots.
   */
  async finalizeAndLinkSnapshot(
    contextId: Id,
    preparation: Preparation,
    mode: HandoffShareMode = "everything",
  ): Promise<{ pkg: AssembledHandoffPackage; state: WorkspaceState }> {
    const state = await this.repo.getState(contextId);
    if (!state) throw new Error(`Space not found: ${contextId}`);
    const pkg = this.previewHandoff(state, preparation, mode);

    const updatedPrep: Preparation = {
      ...preparation,
      lastSnapshotId: pkg.snapshot.id,
      updatedAt: new Date().toISOString(),
    };

    const res = await this.repo.commit({
      contextId: state.context.id,
      expectedRevision: state.context.revision,
      author: "user",
      summary: `Finalized handoff snapshot "${pkg.snapshot.title}" (${pkg.mode})`,
      events: [
        { type: "snapshot.finalized", snapshot: pkg.snapshot },
        { type: "preparation.upserted", preparation: updatedPrep },
      ],
    });

    return { pkg, state: res.state };
  }
}
