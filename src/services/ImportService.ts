import { analyzeIntake, createMoment, inferMomentKind } from "../domain/moments";
import {
  createDomainId,
  slugifyName,
  type Context,
  type Id,
  type Moment,
  type WorkspaceEvent,
  type WorkspaceState,
} from "../domain/types";
import type { MemoryRepository } from "../storage/MemoryRepository";

export interface DroppedItemInput {
  file?: File;
  text?: string;
  title?: string;
  contextNote?: string;
}

export interface IntakeImportResult {
  state: WorkspaceState;
  addedMoments: Moment[];
  analysis: ReturnType<typeof analyzeIntake>;
}

/**
 * Handles zero-ceremony multi-file/note drops: stores original unmodified bytes
 * content-addressed, auto-creates a temporary Space when needed, and returns
 * duplicate + possible-version analysis without ever auto-merging.
 */
export class ImportService {
  constructor(private readonly repo: MemoryRepository) {}

  async importItems(
    items: DroppedItemInput[],
    existingContextId?: Id,
  ): Promise<IntakeImportResult> {
    if (items.length === 0) {
      throw new Error("Add at least one file or note to import.");
    }

    const now = new Date().toISOString();
    let state = existingContextId ? await this.repo.getState(existingContextId) : null;
    const events: WorkspaceEvent[] = [];
    let contextId: Id;
    let expectedRevision: number;

    if (!state) {
      contextId = createDomainId("ctx");
      expectedRevision = 0;
      const firstLabel =
        items[0].title ||
        items[0].file?.name?.replace(/\.[^.]+$/, "") ||
        `Workspace ${new Date().toLocaleDateString()}`;
      const context: Context = {
        id: contextId,
        schemaVersion: 2,
        slug: `${slugifyName(firstLabel)}-${contextId.slice(-4)}`,
        name: items.length > 1 ? `${firstLabel} + ${items.length - 1} more` : firstLabel,
        revision: 0,
        temporary: true,
        visibility: "summary_allowed",
        createdAt: now,
        updatedAt: now,
      };
      events.push({ type: "context.created", context });
    } else {
      contextId = state.context.id;
      expectedRevision = state.context.revision;
    }

    const addedMoments: Moment[] = [];
    for (const item of items) {
      if (item.file) {
        const buf = await item.file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const mimeType = item.file.type || "application/octet-stream";
        const asset = await this.repo.putAsset(bytes, {
          mimeType,
          originalFilename: item.file.name,
          isOriginal: true,
        });
        events.push({ type: "asset.registered", asset });

        const kind = inferMomentKind(mimeType, item.file.name);
        const moment = createMoment(
          {
            contextId,
            kind,
            title: item.title || item.file.name,
            assetHash: asset.hash,
            originalFilename: item.file.name,
            mimeType,
            sizeBytes: bytes.byteLength,
            timing: "at_capture",
            contextNote: item.contextNote,
          },
          now,
        );
        events.push({ type: "moment.added", moment });
        addedMoments.push(moment);
      } else if (item.text?.trim()) {
        const moment = createMoment(
          {
            contextId,
            kind: "note",
            title: item.title || item.text.trim().slice(0, 48),
            body: item.text.trim(),
            timing: "at_capture",
            contextNote: item.contextNote,
          },
          now,
        );
        events.push({ type: "moment.added", moment });
        addedMoments.push(moment);
      }
    }

    const res = await this.repo.commit({
      contextId,
      expectedRevision,
      author: "user",
      summary: `Captured ${addedMoments.length} item(s)`,
      events,
    });

    return {
      state: res.state,
      addedMoments,
      analysis: analyzeIntake(res.state.moments),
    };
  }
}
