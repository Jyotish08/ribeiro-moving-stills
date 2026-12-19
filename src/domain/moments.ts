import {
  createDomainId,
  type AssetHash,
  type ContextTiming,
  type Id,
  type Moment,
  type MomentKind,
  type VersionFamily,
  type Visibility,
} from "./types.js";

export interface DuplicateGroup {
  assetHash: AssetHash;
  moments: Moment[];
}

export interface PossibleVersionGroup {
  stem: string;
  moments: Moment[];
  reason: string;
}

export interface IntakeAnalysis {
  totalMoments: number;
  countsByKind: Record<MomentKind, number>;
  exactDuplicates: DuplicateGroup[];
  possibleVersions: PossibleVersionGroup[];
}

export interface CreateMomentInput {
  contextId: Id;
  kind: MomentKind;
  title?: string;
  body?: string;
  assetHash?: AssetHash;
  previewHash?: AssetHash;
  originalFilename?: string;
  mimeType?: string;
  sizeBytes?: number;
  parentMomentIds?: Id[];
  timing?: ContextTiming;
  contextNote?: string;
  voiceAssetHash?: AssetHash;
  recordedAt?: string;
  visibility?: Visibility;
  tags?: string[];
  versionFamilyId?: Id;
  legacy?: Record<string, unknown>;
}

export function inferMomentKind(mimeType?: string, filename?: string): MomentKind {
  const m = (mimeType ?? "").toLowerCase();
  const f = (filename ?? "").toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|heic|svg)$/.test(f)) return "image";
  if (m.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|webm|flac|aac)$/.test(f)) return "audio";
  if (m.startsWith("video/") || /\.(mp4|mov|mkv|webm)$/.test(f)) return "video";
  if (m.startsWith("text/") || /\.(txt|md|json|jsonl|csv)$/.test(f)) return "note";
  return "file";
}

export function createMoment(input: CreateMomentInput, now = new Date().toISOString()): Moment {
  return {
    id: createDomainId("mom"),
    contextId: input.contextId,
    kind: input.kind,
    title: input.title?.trim() || input.originalFilename?.trim() || undefined,
    body: input.body,
    assetHash: input.assetHash,
    previewHash: input.previewHash,
    originalFilename: input.originalFilename,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    parentMomentIds: Array.from(new Set(input.parentMomentIds ?? [])),
    originalContext: {
      timing: input.timing ?? "at_capture",
      ...(input.contextNote?.trim() ? { note: input.contextNote.trim() } : {}),
      ...(input.voiceAssetHash ? { voiceAssetHash: input.voiceAssetHash } : {}),
      ...(input.recordedAt ? { recordedAt: input.recordedAt } : {}),
    },
    versionFamilyId: input.versionFamilyId,
    visibility: input.visibility ?? "evidence_allowed",
    tags: input.tags,
    legacy: input.legacy,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Strips common version/copy suffixes so "Deck_v1.pdf", "Deck_v2_final.pdf",
 * and "Deck (1).pdf" normalize to the same stem ("deck") for human review.
 * Never auto-merges files.
 */
export function normalizeFilenameStem(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, "");
  return withoutExt
    .toLowerCase()
    .replace(/\s*\(\d+\)\s*$/g, "")
    .replace(/[\s._-]+(v\d+|ver\d+|version\s*\d+|final|draft|rev\d+|copy|edited|new|old)+$/gi, "")
    .replace(/[\s._-]+(v\d+|ver\d+|version\s*\d+|final|draft|rev\d+|copy|edited|new|old)+$/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function findExactDuplicates(moments: Moment[]): DuplicateGroup[] {
  const byHash = new Map<AssetHash, Moment[]>();
  for (const m of moments) {
    if (!m.assetHash) continue;
    const list = byHash.get(m.assetHash) ?? [];
    list.push(m);
    byHash.set(m.assetHash, list);
  }
  const groups: DuplicateGroup[] = [];
  for (const [assetHash, list] of byHash.entries()) {
    if (list.length > 1) {
      groups.push({ assetHash, moments: list });
    }
  }
  return groups;
}

export function findPossibleVersionGroups(moments: Moment[]): PossibleVersionGroup[] {
  const byStem = new Map<string, Moment[]>();
  for (const m of moments) {
    const label = m.originalFilename || m.title;
    if (!label) continue;
    const stem = normalizeFilenameStem(label);
    if (stem.length < 2) continue;
    const list = byStem.get(stem) ?? [];
    list.push(m);
    byStem.set(stem, list);
  }

  const groups: PossibleVersionGroup[] = [];
  for (const [stem, list] of byStem.entries()) {
    if (list.length < 2) continue;
    // Exclude groups where all entries are exact binary duplicates (already reported).
    const uniqueHashes = new Set(list.map((m) => m.assetHash ?? m.id));
    if (uniqueHashes.size < 2) continue;
    groups.push({
      stem,
      moments: list,
      reason: "Similar filename stem with different contents — review before marking a version.",
    });
  }
  return groups;
}

export function analyzeIntake(moments: Moment[]): IntakeAnalysis {
  const countsByKind: Record<MomentKind, number> = {
    file: 0,
    image: 0,
    audio: 0,
    video: 0,
    note: 0,
    mixed: 0,
  };
  for (const m of moments) {
    countsByKind[m.kind] = (countsByKind[m.kind] ?? 0) + 1;
  }
  return {
    totalMoments: moments.length,
    countsByKind,
    exactDuplicates: findExactDuplicates(moments),
    possibleVersions: findPossibleVersionGroups(moments),
  };
}

export function createVersionFamily(
  contextId: Id,
  label: string,
  memberMomentIds: Id[],
  currentMomentId?: Id,
  now = new Date().toISOString(),
): VersionFamily {
  const uniqueMembers = Array.from(new Set(memberMomentIds));
  if (currentMomentId && !uniqueMembers.includes(currentMomentId)) {
    uniqueMembers.push(currentMomentId);
  }
  return {
    id: createDomainId("vf"),
    contextId,
    label: label.trim() || "Untitled version group",
    memberMomentIds: uniqueMembers,
    currentMomentId,
    createdAt: now,
    updatedAt: now,
  };
}

export function setApprovedCurrentVersion(
  family: VersionFamily,
  momentId: Id,
  now = new Date().toISOString(),
): VersionFamily {
  const memberMomentIds = family.memberMomentIds.includes(momentId)
    ? family.memberMomentIds
    : [...family.memberMomentIds, momentId];
  return {
    ...family,
    memberMomentIds,
    currentMomentId: momentId,
    updatedAt: now,
  };
}
