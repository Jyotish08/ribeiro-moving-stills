import { Plus, Trash2 } from "lucide-react";
import type { LogBlock, LogEntry, MediaGroupBlock } from "@/data/logs";

const field = "w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm text-[#111111] outline-none focus:border-[#111111]";
const id = () => `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function LogEditor({ entry, onChange, onDelete }: { entry: LogEntry; onChange: (entry: LogEntry) => void; onDelete: () => void }) {
  const update = (block: LogBlock) => onChange({ ...entry, blocks: entry.blocks.map((item) => item.id === block.id ? block : item) });
  const remove = (blockId: string) => onChange({ ...entry, blocks: entry.blocks.filter((item) => item.id !== blockId) });
  return (
    <div className="mx-auto max-w-[720px] px-6 pb-20 pt-28 sm:pt-36">
      <div className="grid gap-4 border-b border-[#EAEAEA] pb-8 sm:grid-cols-[1fr_150px]">
        <input value={entry.title} onChange={(event) => onChange({ ...entry, title: event.target.value })} className={`${field} sm:col-span-2 text-base font-semibold`} placeholder="Title" />
        <input value={entry.subtitle || ""} onChange={(event) => onChange({ ...entry, subtitle: event.target.value })} className={field} placeholder="Subtitle" />
        <input type="date" value={entry.date} onChange={(event) => onChange({ ...entry, date: event.target.value })} className={field} />
      </div>
      <div className="space-y-6 py-8">
        {entry.blocks.map((block, index) => (
          <section key={block.id} className="rounded-xl border border-[#E5E5E5] p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-[#666666]">{index + 1}. {block.type === "prose" ? "Text" : "Media group"}</span>
              <button type="button" onClick={() => remove(block.id)} aria-label={`Delete block ${index + 1}`}><Trash2 size={14} /></button>
            </div>
            {block.type === "prose" ? (
              <textarea value={block.content} onChange={(event) => update({ ...block, content: event.target.value })} rows={10} className={`${field} resize-y font-mono`} />
            ) : (
              <MediaEditor block={block} onChange={update} />
            )}
          </section>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-[#EAEAEA] pt-6">
        <button type="button" onClick={() => onChange({ ...entry, blocks: [...entry.blocks, { id: id(), type: "prose", content: "" }] })} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm"><Plus size={13} /> Text block</button>
        <button type="button" onClick={() => onChange({ ...entry, blocks: [...entry.blocks, { id: id(), type: "media-group", layout: "stack", items: [] }] })} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm"><Plus size={13} /> Media group</button>
        <button type="button" onClick={onDelete} className="ml-auto text-sm text-[#666666]">Delete log</button>
      </div>
    </div>
  );
}

function MediaEditor({ block, onChange }: { block: MediaGroupBlock; onChange: (block: LogBlock) => void }) {
  return (
    <div className="space-y-4">
      <select value={block.layout} onChange={(event) => onChange({ ...block, layout: event.target.value as MediaGroupBlock["layout"] })} className={field}>
        <option value="stack">Vertical stack</option><option value="rail">Horizontal rail</option>
      </select>
      {block.items.map((item) => (
        <div key={item.id} className="border-t pt-3 text-sm text-[#666666]">
          {item.kind}: {item.kind === "site" ? item.url : item.src}
        </div>
      ))}
    </div>
  );
}
