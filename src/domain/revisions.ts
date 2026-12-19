import { validateLedgerEntryInput } from "./decisions.js";
import {
  createDomainId,
  type Id,
  type WorkspaceCommit,
  type WorkspaceEvent,
} from "./types.js";

export interface BuildCommitInput {
  contextId: Id;
  expectedRevision: number;
  currentRevision: number;
  author: string;
  summary: string;
  events: WorkspaceEvent[];
  now?: string;
  extensions?: Record<string, unknown>;
}

export class RevisionConflictError extends Error {
  public readonly expectedRevision: number;
  public readonly currentRevision: number;

  constructor(expectedRevision: number, currentRevision: number) {
    super(
      `Revision conflict: expected revision ${expectedRevision}, but workspace is at revision ${currentRevision}.`,
    );
    this.name = "RevisionConflictError";
    this.expectedRevision = expectedRevision;
    this.currentRevision = currentRevision;
  }
}

export function validateCommitEvents(events: WorkspaceEvent[]): void {
  if (events.length === 0) {
    throw new Error("A commit must contain at least one event.");
  }
  for (const event of events) {
    if (event.type === "decision.added") {
      validateLedgerEntryInput({
        state: event.entry.state,
        text: event.entry.text,
        reason: event.entry.reason,
        source: event.entry.source,
      });
    }
  }
}

export function buildCommit(input: BuildCommitInput): WorkspaceCommit {
  if (input.expectedRevision !== input.currentRevision) {
    throw new RevisionConflictError(input.expectedRevision, input.currentRevision);
  }
  validateCommitEvents(input.events);

  return {
    id: createDomainId("cmt"),
    contextId: input.contextId,
    revision: input.currentRevision + 1,
    parentRevision: input.currentRevision,
    createdAt: input.now ?? new Date().toISOString(),
    author: input.author.trim() || "user",
    summary: input.summary.trim() || `Commit revision ${input.currentRevision + 1}`,
    events: input.events,
    ...(input.extensions ? { extensions: input.extensions } : {}),
  };
}

export function formatCommitFilename(revision: number): string {
  return `${String(revision).padStart(8, "0")}.json`;
}

export function assertCommitChainValid(commits: WorkspaceCommit[]): void {
  const sorted = [...commits].sort((a, b) => a.revision - b.revision);
  for (let i = 0; i < sorted.length; i++) {
    const commit = sorted[i];
    const expected = i + 1;
    if (commit.revision !== expected) {
      throw new Error(
        `Commit chain gap: expected revision ${expected}, found ${commit.revision}.`,
      );
    }
    if (commit.parentRevision !== expected - 1) {
      throw new Error(
        `Commit ${commit.id} has invalid parentRevision ${commit.parentRevision} (expected ${expected - 1}).`,
      );
    }
  }
}
