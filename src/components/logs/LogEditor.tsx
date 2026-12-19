import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  Globe,
  Image as ImageIcon,
  Plus,
  Rows3,
  Trash2,
  Video,
} from "lucide-react";
import {
  VIEWPORT_PRESETS,
  type ImageMediaItem,
  type LogBlock,
  type LogEntry,
  type MediaGroupBlock,
  type MediaItem,
  type SiteMediaItem,
  type VideoMediaItem,
  type ViewportPreset,
} from "@/data/logs";

interface LogEditorProps {
  entry: LogEntry;
  onChange: (updated: LogEntry) => void;
  onDelete?: () => void;
}

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function LogEditor({ entry, onChange, onDelete }: LogEditorProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const updateBlock = (blockId: string, updater: (b: LogBlock) => LogBlock) => {
    onChange({
      ...entry,
      blocks: entry.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
    });
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= entry.blocks.length) return;
    const next = [...entry.blocks];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    onChange({ ...entry, blocks: next });
  };

  const removeBlock = (blockId: string) => {
    onChange({
      ...entry,
      blocks: entry.blocks.filter((b) => b.id !== blockId),
    });
  };

  const addProseBlock = () => {
    onChange({
      ...entry,
      blocks: [
        ...entry.blocks,
        { id: uid("prose"), type: "prose", content: "" },
      ],
    });
  };

  const addMediaGroupBlock = (layout: "rail" | "stack" = "rail") => {
    onChange({
      ...entry,
      blocks: [
        ...entry.blocks,
        { id: uid("media"), type: "media-group", layout, items: [] },
      ],
    });
  };

  const addMediaItem = (blockId: string, kind: MediaItem["kind"]) => {
    let newItem: MediaItem;
    if (kind === "image") {
      newItem = {
        id: uid("img"),
        kind: "image",
        src: "",
        alt: "",
        caption: "",
        fit: "cover",
      };
    } else if (kind === "video") {
      newItem = {
        id: uid("vid"),
        kind: "video",
        src: "/video/tidal-memory.mp4",
        caption: "",
        autoplayLoop: true,
      };
    } else {
      newItem = {
        id: uid("site"),
        kind: "site",
        url: "https://example.com",
        title: "",
        caption: "",
        viewportPreset: "laptop",
        showFrame: true,
      };
    }

    updateBlock(blockId, (b) => {
      if (b.type !== "media-group") return b;
      return { ...b, items: [...b.items, newItem] };
    });
  };

  const updateMediaItem = (
    blockId: string,
    itemId: string,
    updater: (item: MediaItem) => MediaItem,
  ) => {
    updateBlock(blockId, (b) => {
      if (b.type !== "media-group") return b;
      return {
        ...b,
        items: b.items.map((item) => (item.id === itemId ? updater(item) : item)),
      };
    });
  };

  const moveMediaItem = (blockId: string, index: number, dir: -1 | 1) => {
    updateBlock(blockId, (b) => {
      if (b.type !== "media-group") return b;
      const target = index + dir;
      if (target < 0 || target >= b.items.length) return b;
      const next = [...b.items];
      const [removed] = next.splice(index, 1);
      next.splice(target, 0, removed);
      return { ...b, items: next };
    });
  };

  const removeMediaItem = (blockId: string, itemId: string) => {
    updateBlock(blockId, (b) => {
      if (b.type !== "media-group") return b;
      return { ...b, items: b.items.filter((i) => i.id !== itemId) };
    });
  };

  return (
    <div className="max-w-[680px] mx-auto px-6 pt-16 sm:pt-24 space-y-10">
      {/* Entry Metadata */}
      <div className="space-y-4 pb-8 border-b border-[#EAEAEA]">
        <div className="flex items-center justify-between gap-4">
          <input
            type="date"
            value={entry.date}
            onChange={(e) => onChange({ ...entry, date: e.target.value })}
            aria-label="Entry date"
            className="text-xs text-[#666666] bg-transparent border border-[#EAEAEA] rounded-md px-2.5 py-1 focus:outline-none focus:border-[#111111]"
          />
          <span className="text-[11px] text-[#888888] tracking-tight">
            /logs/{entry.slug}
          </span>
        </div>

        <input
          type="text"
          value={entry.title}
          onChange={(e) => onChange({ ...entry, title: e.target.value })}
          placeholder="Entry title"
          aria-label="Entry title"
          className="w-full text-[18px] font-semibold tracking-[-0.01em] text-[#111111] placeholder:text-[#BBBBBB] bg-transparent border-0 focus:outline-none p-0"
        />

        <input
          type="text"
          value={entry.subtitle || ""}
          onChange={(e) => onChange({ ...entry, subtitle: e.target.value })}
          placeholder="Optional short subtitle or context…"
          aria-label="Entry subtitle"
          className="w-full text-[14.5px] text-[#666666] placeholder:text-[#BBBBBB] bg-transparent border-0 focus:outline-none p-0"
        />
      </div>

      {/* Ordered Blocks */}
      <div className="space-y-8">
        {entry.blocks.map((block, index) => (
          <div
            key={block.id}
            className="rounded-2xl border border-[#EAEAEA] bg-white p-5 space-y-4"
          >
            {/* Block Header */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F2F2F2]">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#666666]">
                {block.type === "prose" ? "Prose Block" : "Media Group"}
              </span>

              <div className="flex items-center gap-1.5">
                {block.type === "media-group" && (
                  <div className="inline-flex items-center rounded-lg border border-[#E5E5E5] p-0.5 mr-2 bg-[#FAFAFA]">
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(block.id, (b) =>
                          b.type === "media-group" ? { ...b, layout: "rail" } : b,
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                        block.layout === "rail"
                          ? "bg-white text-[#111111] shadow-sm font-medium"
                          : "text-[#666666] hover:text-[#111111]"
                      }`}
                    >
                      <Columns2 size={12} aria-hidden />
                      <span>Horizontal Slider</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(block.id, (b) =>
                          b.type === "media-group" ? { ...b, layout: "stack" } : b,
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                        block.layout === "stack"
                          ? "bg-white text-[#111111] shadow-sm font-medium"
                          : "text-[#666666] hover:text-[#111111]"
                      }`}
                    >
                      <Rows3 size={12} aria-hidden />
                      <span>Vertical Stack</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => moveBlock(index, -1)}
                  disabled={index === 0}
                  aria-label="Move block up"
                  className="p-1.5 rounded-md text-[#666666] hover:text-[#111111] hover:bg-[#F5F5F5] disabled:opacity-30"
                >
                  <ArrowUp size={13} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => moveBlock(index, 1)}
                  disabled={index === entry.blocks.length - 1}
                  aria-label="Move block down"
                  className="p-1.5 rounded-md text-[#666666] hover:text-[#111111] hover:bg-[#F5F5F5] disabled:opacity-30"
                >
                  <ArrowDown size={13} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => removeBlock(block.id)}
                  aria-label="Remove block"
                  className="p-1.5 rounded-md text-[#666666] hover:text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={13} aria-hidden />
                </button>
              </div>
            </div>

            {/* Prose Editor */}
            {block.type === "prose" && (
              <div className="space-y-2">
                <textarea
                  value={block.content}
                  onChange={(e) =>
                    updateBlock(block.id, (b) =>
                      b.type === "prose" ? { ...b, content: e.target.value } : b,
                    )
                  }
                  rows={6}
                  placeholder="Write paragraphs… Use ## Heading, **bold**, or [link](https://...)"
                  className="w-full resize-y rounded-lg border border-[#EAEAEA] bg-[#FAFAFA] p-3.5 text-[14.5px] leading-[1.65] text-[#111111] placeholder:text-[#AAAAAA] focus:bg-white focus:border-[#111111] focus:outline-none"
                />
                <p className="text-[11px] text-[#888888]">
                  Supports <code className="bg-[#F5F5F5] px-1 rounded">## Heading</code>,{" "}
                  <code className="bg-[#F5F5F5] px-1 rounded">**bold**</code>, and{" "}
                  <code className="bg-[#F5F5F5] px-1 rounded">[label](url)</code>.
                </p>
              </div>
            )}

            {/* Media Group Editor */}
            {block.type === "media-group" && (
              <MediaGroupEditor
                block={block}
                onAddItem={(kind) => addMediaItem(block.id, kind)}
                onUpdateItem={(itemId, updater) => updateMediaItem(block.id, itemId, updater)}
                onMoveItem={(idx, dir) => moveMediaItem(block.id, idx, dir)}
                onRemoveItem={(itemId) => removeMediaItem(block.id, itemId)}
              />
            )}
          </div>
        ))}
      </div>

      {/* Add Block Controls */}
      <div className="flex flex-wrap items-center gap-2.5 pt-2">
        <button
          type="button"
          onClick={addProseBlock}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-2 text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors"
        >
          <Plus size={13} aria-hidden />
          <span>Add Prose Block</span>
        </button>
        <button
          type="button"
          onClick={() => addMediaGroupBlock("rail")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-2 text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors"
        >
          <Plus size={13} aria-hidden />
          <span>Add Media Group</span>
        </button>
      </div>

      {/* Delete Entry */}
      {onDelete && (
        <div className="pt-10 border-t border-[#EAEAEA] flex items-center justify-between">
          <span className="text-xs text-[#888888]">
            Stored locally in IndexedDB. Changes save automatically.
          </span>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="text-xs text-[#666666] hover:text-red-600 transition-colors"
            >
              Delete log…
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-1 text-xs text-[#666666] hover:text-[#111111]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="rounded-lg bg-red-600 px-3 py-1 text-xs text-white hover:bg-red-700"
              >
                Confirm Delete
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface MediaGroupEditorProps {
  block: MediaGroupBlock;
  onAddItem: (kind: MediaItem["kind"]) => void;
  onUpdateItem: (itemId: string, updater: (item: MediaItem) => MediaItem) => void;
  onMoveItem: (index: number, dir: -1 | 1) => void;
  onRemoveItem: (itemId: string) => void;
}

function MediaGroupEditor({
  block,
  onAddItem,
  onUpdateItem,
  onMoveItem,
  onRemoveItem,
}: MediaGroupEditorProps) {
  return (
    <div className="space-y-4">
      {block.items.length === 0 && (
        <p className="text-xs text-[#888888] py-4 text-center border border-dashed border-[#E5E5E5] rounded-xl">
          No media items yet. Add an image, interactive video, or live website embed below.
        </p>
      )}

      {block.items.map((item, idx) => (
        <div
          key={item.id}
          className="rounded-xl border border-[#EAEAEA] bg-[#FAFAFA] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#111111]">
              {item.kind === "image" && <ImageIcon size={12} aria-hidden />}
              {item.kind === "video" && <Video size={12} aria-hidden />}
              {item.kind === "site" && <Globe size={12} aria-hidden />}
              <span className="capitalize">
                {item.kind === "site" ? "Live Website Embed" : item.kind}
              </span>
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onMoveItem(idx, -1)}
                disabled={idx === 0}
                aria-label="Move item up"
                className="p-1 rounded text-[#666666] hover:text-[#111111] disabled:opacity-30"
              >
                <ArrowUp size={12} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onMoveItem(idx, 1)}
                disabled={idx === block.items.length - 1}
                aria-label="Move item down"
                className="p-1 rounded text-[#666666] hover:text-[#111111] disabled:opacity-30"
              >
                <ArrowDown size={12} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onRemoveItem(item.id)}
                aria-label="Remove item"
                className="p-1 rounded text-[#666666] hover:text-red-600"
              >
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
          </div>

          {item.kind === "image" && (
            <ImageItemFields
              item={item}
              onUpdate={(next) => onUpdateItem(item.id, () => next)}
            />
          )}

          {item.kind === "video" && (
            <VideoItemFields
              item={item}
              onUpdate={(next) => onUpdateItem(item.id, () => next)}
            />
          )}

          {item.kind === "site" && (
            <SiteItemFields
              item={item}
              onUpdate={(next) => onUpdateItem(item.id, () => next)}
            />
          )}

          <input
            type="text"
            value={item.caption || ""}
            onChange={(e) =>
              onUpdateItem(item.id, (prev) => ({ ...prev, caption: e.target.value }))
            }
            placeholder="Optional bottom-left caption…"
            className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#AAAAAA] focus:border-[#111111] focus:outline-none"
          />
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => onAddItem("image")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] hover:border-[#111111] transition-colors"
        >
          <ImageIcon size={12} aria-hidden />
          <span>+ Image</span>
        </button>
        <button
          type="button"
          onClick={() => onAddItem("video")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] hover:border-[#111111] transition-colors"
        >
          <Video size={12} aria-hidden />
          <span>+ Video</span>
        </button>
        <button
          type="button"
          onClick={() => onAddItem("site")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] hover:border-[#111111] transition-colors"
        >
          <Globe size={12} aria-hidden />
          <span>+ Live Site Embed</span>
        </button>
      </div>
    </div>
  );
}

function ImageItemFields({
  item,
  onUpdate,
}: {
  item: ImageMediaItem;
  onUpdate: (next: ImageMediaItem) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={item.src.startsWith("data:") ? "(Uploaded local image)" : item.src}
          onChange={(e) => onUpdate({ ...item, src: e.target.value })}
          placeholder="Image URL (https://... or /path)"
          className="flex-1 min-w-[200px] rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#AAAAAA] focus:border-[#111111] focus:outline-none"
        />
        <label className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] hover:border-[#111111] cursor-pointer">
          Upload
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const dataUrl = await readFileAsDataUrl(file);
              onUpdate({ ...item, src: dataUrl, alt: item.alt || file.name });
            }}
          />
        </label>
        <select
          value={item.fit || "cover"}
          onChange={(e) =>
            onUpdate({ ...item, fit: e.target.value as "cover" | "contain" })
          }
          aria-label="Image object fit"
          className="rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
        >
          <option value="cover">Cover</option>
          <option value="contain">Contain</option>
        </select>
      </div>
    </div>
  );
}

function VideoItemFields({
  item,
  onUpdate,
}: {
  item: VideoMediaItem;
  onUpdate: (next: VideoMediaItem) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={item.src.startsWith("data:") ? "(Uploaded local video)" : item.src}
          onChange={(e) => onUpdate({ ...item, src: e.target.value })}
          placeholder="Video URL (MP4 / WebM)"
          className="flex-1 min-w-[200px] rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#AAAAAA] focus:border-[#111111] focus:outline-none"
        />
        <label className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] hover:border-[#111111] cursor-pointer">
          Upload
          <input
            type="file"
            accept="video/mp4,video/webm,video/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const dataUrl = await readFileAsDataUrl(file);
              onUpdate({ ...item, src: dataUrl });
            }}
          />
        </label>
      </div>
      <label className="inline-flex items-center gap-2 text-xs text-[#666666] cursor-pointer">
        <input
          type="checkbox"
          checked={item.autoplayLoop ?? true}
          onChange={(e) => onUpdate({ ...item, autoplayLoop: e.target.checked })}
          className="rounded border-[#CCCCCC]"
        />
        <span>Autoplay & loop</span>
      </label>
    </div>
  );
}

function SiteItemFields({
  item,
  onUpdate,
}: {
  item: SiteMediaItem;
  onUpdate: (next: SiteMediaItem) => void;
}) {
  return (
    <div className="space-y-2.5">
      <input
        type="url"
        value={item.url}
        onChange={(e) => onUpdate({ ...item, url: e.target.value })}
        placeholder="https://example.com"
        className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#111111] placeholder:text-[#AAAAAA] focus:border-[#111111] focus:outline-none"
      />

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={item.viewportPreset}
          onChange={(e) =>
            onUpdate({ ...item, viewportPreset: e.target.value as ViewportPreset })
          }
          aria-label="Viewport window size preset"
          className="rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
        >
          <option value="desktop">{VIEWPORT_PRESETS.desktop.label}</option>
          <option value="laptop">{VIEWPORT_PRESETS.laptop.label}</option>
          <option value="tablet">{VIEWPORT_PRESETS.tablet.label}</option>
          <option value="mobile">{VIEWPORT_PRESETS.mobile.label}</option>
          <option value="custom">Custom (Width × Height)</option>
        </select>

        {item.viewportPreset === "custom" && (
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={240}
              max={2560}
              value={item.customWidth || 1024}
              onChange={(e) =>
                onUpdate({ ...item, customWidth: Number(e.target.value) || 1024 })
              }
              aria-label="Custom width"
              className="w-20 rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs text-[#111111] tabular-nums"
            />
            <span className="text-xs text-[#888888]">×</span>
            <input
              type="number"
              min={200}
              max={2560}
              value={item.customHeight || 640}
              onChange={(e) =>
                onUpdate({ ...item, customHeight: Number(e.target.value) || 640 })
              }
              aria-label="Custom height"
              className="w-20 rounded-lg border border-[#E5E5E5] bg-white px-2.5 py-1.5 text-xs text-[#111111] tabular-nums"
            />
          </div>
        )}

        <label className="inline-flex items-center gap-1.5 text-xs text-[#666666] ml-auto cursor-pointer">
          <input
            type="checkbox"
            checked={item.showFrame !== false}
            onChange={(e) => onUpdate({ ...item, showFrame: e.target.checked })}
            className="rounded border-[#CCCCCC]"
          />
          <span>Window frame</span>
        </label>
      </div>
    </div>
  );
}
