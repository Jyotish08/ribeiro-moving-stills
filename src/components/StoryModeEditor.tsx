import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Columns2, ImagePlus, Link2, Rows3, Text, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { StoryBlock, StoryMediaItem } from "@/data/artworks";
import { fetchLinkMeta } from "@/lib/linkMeta";
import { normalizeLiveUrl, storeImageFile } from "@/lib/media";
import { InlineAudioPlayer } from "./InlineAudioPlayer";
import { MilestoneLinkPill } from "./MilestoneLinkPill";
import { PortalImage } from "./PortalImage";

interface StoryModeEditorProps {
  blocks: StoryBlock[];
  readOnly?: boolean;
  onSave?: (blocks: StoryBlock[]) => Promise<void> | void;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function StoryModeEditor({
  blocks,
  readOnly = false,
  onSave,
}: StoryModeEditorProps) {
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [portalEditingItemId, setPortalEditingItemId] = useState<string | null>(null);
  const [portalDraft, setPortalDraft] = useState("");

  const stackFileRef = useRef<HTMLInputElement>(null);
  const stripFileRef = useRef<HTMLInputElement>(null);

  const commit = async (next: StoryBlock[]) => {
    await onSave?.(next);
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = blocks.slice();
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    commit(next);
  };

  const removeBlock = (id: string) => {
    commit(blocks.filter((b) => b.id !== id));
  };

  const addProseBlock = () => {
    commit([...blocks, { id: uid("prose"), type: "prose", text: "" }]);
  };

  const handleImagesPicked = async (files: FileList | null, layout: "media-stack" | "media-strip") => {
    if (!files || files.length === 0) return;
    try {
      const items: StoryMediaItem[] = [];
      for (const file of Array.from(files)) {
        const src = await storeImageFile(file);
        items.push({ id: uid("img"), src, alt: file.name.replace(/\.[^.]+$/, "") });
      }
      commit([...blocks, { id: uid("media"), type: layout, items }]);
    } catch (err) {
      toast.error("Could not add image", { description: (err as Error).message });
    }
  };

  const addLinkPill = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeLiveUrl(linkDraft);
    if (!norm || linkBusy) {
      toast.error("Enter a valid http(s) URL");
      return;
    }
    setLinkBusy(true);
    try {
      const meta = await fetchLinkMeta(norm);
      const next: StoryBlock = {
        id: uid("link"),
        type: "link-pill",
        url: meta.url,
        title: meta.title,
        domain: meta.domain,
        platform: meta.platform,
      };
      await commit([...blocks, next]);
      setLinkDraft("");
      setLinkInputOpen(false);
    } finally {
      setLinkBusy(false);
    }
  };

  const savePortalUrl = (blockId: string, itemId: string) => {
    const trimmed = portalDraft.trim();
    const norm = trimmed ? normalizeLiveUrl(trimmed) : null;
    if (trimmed && !norm) {
      toast.error("Enter a valid http(s) URL");
      return;
    }
    const next = blocks.map((b) => {
      if (b.id !== blockId || (b.type !== "media-stack" && b.type !== "media-strip")) return b;
      return {
        ...b,
        items: b.items.map((it) =>
          it.id === itemId ? { ...it, portalUrl: norm ?? undefined } : it,
        ),
      };
    });
    setPortalEditingItemId(null);
    setPortalDraft("");
    commit(next);
  };

  if (readOnly && blocks.length === 0) return null;

  return (
    <section className="max-w-[680px] mx-auto space-y-6" aria-label="Story">
      {blocks.length > 0 && (
        <div className="space-y-6">
          {blocks.map((block, index) => (
            <div key={block.id} className="group/block relative">
              {/* Lightweight hover reorder / remove controls */}
              {!readOnly && (
                <div className="flex items-center justify-end gap-1 mb-1.5 opacity-0 group-hover/block:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveBlock(index, -1)}
                    aria-label="Move block up"
                    className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-25"
                  >
                    <ArrowUp size={13} aria-hidden />
                  </button>
                  <button
                    type="button"
                    disabled={index === blocks.length - 1}
                    onClick={() => moveBlock(index, 1)}
                    aria-label="Move block down"
                    className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-25"
                  >
                    <ArrowDown size={13} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBlock(block.id)}
                    aria-label="Remove block"
                    className="p-1 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 size={13} aria-hidden />
                  </button>
                </div>
              )}

              {block.type === "prose" &&
                (readOnly ? (
                  block.text.trim() ? (
                    <p className="text-base leading-relaxed text-foreground/90 whitespace-pre-wrap">
                      {block.text}
                    </p>
                  ) : null
                ) : (
                  <textarea
                    rows={Math.max(2, block.text.split("\n").length)}
                    defaultValue={block.text}
                    placeholder="Write a note, observation, or turning point…"
                    onBlur={(e) => {
                      const val = e.target.value;
                      if (val !== block.text) {
                        commit(blocks.map((b) => (b.id === block.id ? { ...b, text: val } : b)));
                      }
                    }}
                    className="w-full bg-transparent resize-none text-base leading-relaxed text-foreground/90 placeholder:text-muted-foreground/50 focus:outline-none"
                  />
                ))}

              {block.type === "media-stack" && (
                <div className="space-y-4">
                  {block.items.map((item) => (
                    <div key={item.id} className="space-y-1.5">
                      <PortalImage item={item} />
                      {!readOnly && (
                        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                          {portalEditingItemId === item.id ? (
                            <div className="flex items-center gap-2 w-full">
                              <input
                                type="url"
                                value={portalDraft}
                                onChange={(e) => setPortalDraft(e.target.value)}
                                placeholder="Destination URL (https://...)"
                                className="flex-1 bg-transparent border-b border-[var(--ara-hairline)] py-1 text-xs text-foreground focus:outline-none"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    savePortalUrl(block.id, item.id);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => savePortalUrl(block.id, item.id)}
                                className="text-foreground hover:opacity-80"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setPortalEditingItemId(null)}
                                className="hover:text-foreground"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPortalDraft(item.portalUrl || "");
                                setPortalEditingItemId(item.id);
                              }}
                              className="opacity-60 hover:opacity-100 transition-opacity"
                            >
                              {item.portalUrl ? "Edit portal link" : "+ Add portal link"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {block.type === "media-strip" && (
                <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                  {block.items.map((item) => (
                    <div key={item.id} className="shrink-0 w-[min(78vw,340px)] space-y-1.5">
                      <PortalImage item={item} />
                      {!readOnly && (
                        <div className="text-[11px] text-muted-foreground">
                          {portalEditingItemId === item.id ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="url"
                                value={portalDraft}
                                onChange={(e) => setPortalDraft(e.target.value)}
                                placeholder="Destination URL"
                                className="flex-1 bg-transparent border-b border-[var(--ara-hairline)] py-1 text-xs text-foreground focus:outline-none"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    savePortalUrl(block.id, item.id);
                                  }
                                }}
                              />
                              <button type="button" onClick={() => savePortalUrl(block.id, item.id)} className="text-foreground">
                                Save
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPortalDraft(item.portalUrl || "");
                                setPortalEditingItemId(item.id);
                              }}
                              className="opacity-60 hover:opacity-100"
                            >
                              {item.portalUrl ? "Edit portal link" : "+ Add portal link"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {block.type === "link-pill" && (
                <div>
                  <MilestoneLinkPill
                    item={block}
                    editable={!readOnly}
                    onRename={(nextTitle) => {
                      commit(
                        blocks.map((b) =>
                          b.id === block.id && b.type === "link-pill"
                            ? { ...b, title: nextTitle }
                            : b,
                        ),
                      );
                    }}
                  />
                </div>
              )}

              {block.type === "audio" && (
                <InlineAudioPlayer
                  seed={block.id}
                  audioUrl={block.audioUrl}
                  audioMeta={{ durationSeconds: block.durationSec, recordedAt: "" }}
                  peaks={block.waveformPeaks}
                  compact
                  variant="revisit"
                  label={block.label || "Story audio"}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className="pt-2 space-y-3">
          <input
            ref={stackFileRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              handleImagesPicked(e.target.files, "media-stack");
              e.target.value = "";
            }}
          />
          <input
            ref={stripFileRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              handleImagesPicked(e.target.files, "media-strip");
              e.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={addProseBlock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground transition-colors"
            >
              <Text size={12} aria-hidden />
              <span>Note</span>
            </button>

            <button
              type="button"
              onClick={() => stackFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground transition-colors"
            >
              <Rows3 size={12} aria-hidden />
              <span>Image stack</span>
            </button>

            <button
              type="button"
              onClick={() => stripFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground transition-colors"
            >
              <Columns2 size={12} aria-hidden />
              <span>Image strip</span>
            </button>

            <button
              type="button"
              onClick={() => setLinkInputOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground transition-colors"
            >
              <Link2 size={12} aria-hidden />
              <span>Milestone link</span>
            </button>
          </div>

          {linkInputOpen && (
            <form onSubmit={addLinkPill} className="flex items-center gap-2 pt-1">
              <input
                type="url"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="Paste YouTube, GitHub, Instagram, or web URL…"
                autoFocus
                className="flex-1 bg-transparent border-b border-[var(--ara-hairline)] py-1.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-foreground/40"
              />
              <button
                type="submit"
                disabled={linkBusy || !linkDraft.trim()}
                className="px-3 py-1.5 rounded-md bg-foreground text-background text-xs font-medium disabled:opacity-40"
              >
                {linkBusy ? "Adding…" : "Add"}
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
