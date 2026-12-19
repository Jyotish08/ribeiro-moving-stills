import type { Artwork } from "../../data/artworks";
import type { LogEntry } from "../../data/logs";
import type { Room } from "../../data/rooms";
import type {
  HistoricalUpdate,
  MaterialSelection,
  Moment,
  Preparation,
  Visibility,
} from "../../domain/types";

export interface MigratedArchiveResult {
  moments: Moment[];
  selections: MaterialSelection[];
  preparations: Preparation[];
}

function isSealed(sealedUntil?: string, nowMs = Date.now()): boolean {
  if (!sealedUntil) return false;
  const parsed = Date.parse(sealedUntil);
  return !Number.isNaN(parsed) && parsed > nowMs;
}

/**
 * Pure, non-destructive migration mapping legacy ARA records into unified v2 domain objects:
 *  - Artwork -> Moment (parentId -> parentMomentIds[], audio -> originalContext.voiceAssetHash)
 *  - revisitMemos[] / retrospectiveNotes[] -> HistoricalUpdate[] (NEVER turned into confirmed decisions)
 *  - voicePins[] -> MaterialSelection[]
 *  - Room -> Preparation
 *  - LogEntry -> text/mixed Moment
 * Preserves sealedUntil disclosure restrictions as visibility: "private".
 */
export function migrateLegacyArchive(input: {
  contextId: string;
  artworks: Artwork[];
  rooms?: Room[];
  logs?: LogEntry[];
  nowMs?: number;
}): MigratedArchiveResult {
  const { contextId, artworks, rooms = [], logs = [], nowMs = Date.now() } = input;
  const moments: Moment[] = [];
  const selections: MaterialSelection[] = [];
  const preparations: Preparation[] = [];

  for (const art of artworks) {
    const sealed = isSealed(art.sealedUntil, nowMs);
    const visibility: Visibility = sealed ? "private" : "evidence_allowed";

    const updates: HistoricalUpdate[] = [];
    for (const r of art.revisitMemos ?? []) {
      updates.push({
        id: r.id,
        kind: "revisit_memo",
        createdAt: r.recordedAt,
        text: r.note,
        label: r.label,
        audioAssetHash: r.audioUrl,
        durationSec: r.durationSec,
        waveformPeaks: r.waveformPeaks,
      });
    }
    for (let i = 0; i < (art.retrospectiveNotes ?? []).length; i++) {
      const n = art.retrospectiveNotes![i];
      updates.push({
        id: `${art.id}-retro-${i + 1}`,
        kind: "retrospective_note",
        createdAt: n.writtenAt,
        text: n.note,
      });
    }

    const kind =
      art.medium === "ai-video"
        ? "video"
        : art.hasVisualCover === false
          ? "note"
          : art.mediaPreview.kind === "video"
            ? "video"
            : "image";

    const moment: Moment = {
      id: art.id,
      contextId,
      kind,
      title: art.title,
      body: art.initialDriveNote,
      assetHash:
        art.mediaPreview.kind === "image" || art.mediaPreview.kind === "video"
          ? art.mediaPreview.src
          : undefined,
      parentMomentIds: art.parentId ? [art.parentId] : [],
      originalContext: {
        timing: "imported",
        note: art.initialDriveNote,
        voiceAssetHash: art.audioUrl ?? undefined,
        recordedAt: art.audioMeta.recordedAt,
        recordedOn: art.audioMeta.recordedOn,
        sealedUntil: art.sealedUntil,
        missingReason: art.audioMeta.missingReason,
      },
      ...(updates.length > 0 ? { updates } : {}),
      visibility,
      tags: [art.eraLabel, art.emotionTag, art.medium].filter(Boolean),
      legacy: {
        status: art.status,
        branchNote: art.branchNote,
        eraLabel: art.eraLabel,
        emotionTag: art.emotionTag,
        medium: art.medium,
        domain: art.domain,
        liveUrl: art.liveUrl,
        aiRecipe: art.aiRecipe,
        sealedUntil: art.sealedUntil,
        blindRevealDefault: art.blindRevealDefault,
        storyBlocks: art.storyBlocks,
      },
      createdAt: art.dateCreated ? `${art.dateCreated}T00:00:00.000Z` : new Date(nowMs).toISOString(),
      updatedAt: art.dateCreated ? `${art.dateCreated}T00:00:00.000Z` : new Date(nowMs).toISOString(),
    };
    moments.push(moment);

    for (const pin of art.voicePins ?? []) {
      selections.push({
        id: pin.id,
        contextId,
        momentId: art.id,
        assetHash: pin.audioUrl,
        anchor: {
          kind: "image_region",
          xPct: pin.xPct,
          yPct: pin.yPct,
        },
        label: pin.label,
        excerpt: pin.label,
        visibility,
        createdAt: moment.createdAt,
        updatedAt: moment.updatedAt,
      });
    }
  }

  for (const room of rooms) {
    preparations.push({
      id: room.id,
      contextId,
      name: room.title,
      objective: room.subtitle || undefined,
      requirements: [],
      items: room.artworkIds.map((aid) => ({
        id: `${room.id}-item-${aid}`,
        kind: "fixed_moment" as const,
        targetId: aid,
      })),
      includeDecisions: false,
      excludePrivate: true,
      excludeSuperseded: true,
      excludeUnrelatedVersions: true,
      legacyRoomId: room.id,
      createdAt: room.createdAt,
      updatedAt: room.createdAt,
    });
  }

  for (const log of logs) {
    const proseText = log.blocks
      .filter((b) => b.type === "prose")
      .map((b) => (b.type === "prose" ? b.content : ""))
      .join("\n\n");
    const hasMedia = log.blocks.some((b) => b.type === "media-group");
    moments.push({
      id: `log-${log.id}`,
      contextId,
      kind: hasMedia ? "mixed" : "note",
      title: log.title,
      body: proseText,
      parentMomentIds: [],
      originalContext: {
        timing: "imported",
        note: log.subtitle,
        recordedAt: log.updatedAt,
      },
      visibility: "evidence_allowed",
      legacy: {
        slug: log.slug,
        subtitle: log.subtitle,
        date: log.date,
        blocks: log.blocks,
      },
      createdAt: log.date ? `${log.date}T00:00:00.000Z` : log.updatedAt,
      updatedAt: log.updatedAt,
    });
  }

  return { moments, selections, preparations };
}
