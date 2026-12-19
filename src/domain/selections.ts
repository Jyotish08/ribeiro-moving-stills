import {
  createDomainId,
  type AssetHash,
  type Id,
  type MaterialSelection,
  type Moment,
  type SelectionAnchor,
  type Visibility,
} from "./types.js";

export type Phase2SelectionKind =
  | "audio_range"
  | "video_range"
  | "text_range"
  | "image_region"
  | "pdf_page";

export interface CreateSelectionInput {
  contextId: Id;
  moment: Moment;
  anchor: SelectionAnchor;
  excerpt?: string;
  label?: string;
  visibility?: Visibility;
  sourceRevision?: number;
}

export interface SelectionResolution {
  status: "valid" | "stale_hash" | "stale_revision" | "missing_source" | "out_of_bounds";
  selection: MaterialSelection;
  warning?: string;
}

/**
 * Legacy spatial voice pin shape (from src/types/artwork.ts).
 * Upgraded additively to expose as `image_region` selections without mutating records.
 */
export interface LegacySpatialVoicePin {
  id: string;
  x: number;
  y: number;
  label?: string;
  audioUrl?: string;
  note?: string;
  createdAt?: string;
}

/**
 * Creates a MaterialSelection strictly anchored to the source Moment's immutable
 * asset hash (for binary media) or explicit source revision / content hash (for text).
 */
export function createAnchoredSelection(
  input: CreateSelectionInput,
  now = new Date().toISOString(),
): MaterialSelection {
  const { moment, anchor } = input;

  if (anchor.kind === "audio_range" || anchor.kind === "video_range") {
    const startMs =
      anchor.startMs ?? (anchor.startSec !== undefined ? Math.round(anchor.startSec * 1000) : 0);
    const endMs =
      anchor.endMs ?? (anchor.endSec !== undefined ? Math.round(anchor.endSec * 1000) : startMs);
    if (startMs < 0 || endMs < startMs) {
      throw new Error("Invalid time range: endMs must be >= startMs >= 0.");
    }
    return {
      id: createDomainId("sel"),
      contextId: input.contextId,
      momentId: moment.id,
      assetHash: moment.assetHash,
      sourceRevision: input.sourceRevision,
      anchor: {
        ...anchor,
        startMs,
        endMs,
        startSec: startMs / 1000,
        endSec: endMs / 1000,
      },
      excerpt: input.excerpt,
      label: input.label?.trim() || undefined,
      visibility: input.visibility ?? moment.visibility,
      createdAt: now,
      updatedAt: now,
    };
  }

  if (anchor.kind === "text_range") {
    const start = anchor.startOffset ?? 0;
    const end = anchor.endOffset ?? start;
    if (start < 0 || end < start) {
      throw new Error("Invalid text range: endOffset must be >= startOffset >= 0.");
    }
    const body = moment.body ?? "";
    const excerpt = input.excerpt ?? (body.length >= end ? body.slice(start, end) : undefined);
    const contentHash = moment.assetHash ?? computeSimpleTextFingerprint(body);
    return {
      id: createDomainId("sel"),
      contextId: input.contextId,
      momentId: moment.id,
      assetHash: contentHash,
      sourceRevision: input.sourceRevision ?? 1,
      anchor: {
        kind: "text_range",
        startOffset: start,
        endOffset: end,
      },
      excerpt,
      label: input.label?.trim() || undefined,
      visibility: input.visibility ?? moment.visibility,
      createdAt: now,
      updatedAt: now,
    };
  }

  if (anchor.kind === "pdf_page") {
    const page = anchor.page ?? 1;
    if (!Number.isInteger(page) || page < 1) {
      throw new Error("PDF page selection must use a positive integer page number.");
    }
    return {
      id: createDomainId("sel"),
      contextId: input.contextId,
      momentId: moment.id,
      assetHash: moment.assetHash,
      sourceRevision: input.sourceRevision,
      anchor: { kind: "pdf_page", page },
      excerpt: input.excerpt,
      label: input.label?.trim() || `Page ${page}`,
      visibility: input.visibility ?? moment.visibility,
      createdAt: now,
      updatedAt: now,
    };
  }

  return {
    id: createDomainId("sel"),
    contextId: input.contextId,
    momentId: moment.id,
    assetHash: moment.assetHash,
    sourceRevision: input.sourceRevision,
    anchor,
    excerpt: input.excerpt,
    label: input.label?.trim() || undefined,
    visibility: input.visibility ?? moment.visibility,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Deterministic lightweight fingerprint for text-only Moments without binary assetHash.
 * Ensures text ranges never silently drift onto modified documents.
 */
export function computeSimpleTextFingerprint(text: string): AssetHash {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `txt:${(h1 >>> 0).toString(16).padStart(8, "0")}:${text.length}`;
}

/**
 * Validates that a selection still safely binds to its source Moment.
 * Never silently shifts text offsets onto a modified document.
 */
export function resolveSelectionAnchor(
  selection: MaterialSelection,
  moment: Moment | undefined,
  currentSourceRevision?: number,
): SelectionResolution {
  if (!moment) {
    return {
      status: "missing_source",
      selection,
      warning: "The original source item for this saved part is missing.",
    };
  }

  if (selection.anchor.kind === "text_range") {
    const expectedHash = selection.assetHash;
    const currentHash = moment.assetHash ?? computeSimpleTextFingerprint(moment.body ?? "");
    if (expectedHash && expectedHash !== currentHash) {
      return {
        status: "stale_hash",
        selection,
        warning:
          "The source text has changed since this part was saved. Showing the preserved excerpt instead of shifting offsets.",
      };
    }
    if (
      selection.sourceRevision !== undefined &&
      currentSourceRevision !== undefined &&
      selection.sourceRevision !== currentSourceRevision
    ) {
      return {
        status: "stale_revision",
        selection,
        warning: `Bound to revision ${selection.sourceRevision}; current revision is ${currentSourceRevision}.`,
      };
    }
    const start = selection.anchor.startOffset ?? 0;
    const end = selection.anchor.endOffset ?? start;
    const bodyLen = (moment.body ?? "").length;
    if (bodyLen > 0 && end > bodyLen) {
      return {
        status: "out_of_bounds",
        selection,
        warning: "Text range exceeds current document length; preserved excerpt retained.",
      };
    }
    return { status: "valid", selection };
  }

  // Binary-backed selections strictly check immutable asset hash
  if (selection.assetHash && moment.assetHash && selection.assetHash !== moment.assetHash) {
    return {
      status: "stale_hash",
      selection,
      warning:
        "Asset hash mismatch: this saved part points to an earlier immutable version of the file.",
    };
  }

  return { status: "valid", selection };
}

/**
 * Non-destructively exposes a legacy spatial voice pin as an `image_region` MaterialSelection.
 */
export function spatialPinToImageRegionSelection(
  pin: LegacySpatialVoicePin,
  contextId: Id,
  moment: Moment,
): MaterialSelection {
  const xPct = Math.max(0, Math.min(100, pin.x <= 1 ? pin.x * 100 : pin.x));
  const yPct = Math.max(0, Math.min(100, pin.y <= 1 ? pin.y * 100 : pin.y));
  const now = pin.createdAt ?? new Date().toISOString();
  return {
    id: `sel-pin-${pin.id}`,
    contextId,
    momentId: moment.id,
    assetHash: moment.assetHash,
    anchor: {
      kind: "image_region",
      xPct,
      yPct,
      wPct: 6,
      hPct: 6,
    },
    excerpt: pin.note || pin.label,
    label: pin.label || "Spatial voice pin",
    visibility: moment.visibility,
    createdAt: now,
    updatedAt: now,
    extensions: {
      legacyPinId: pin.id,
      ...(pin.audioUrl ? { audioUrl: pin.audioUrl } : {}),
    },
  };
}
