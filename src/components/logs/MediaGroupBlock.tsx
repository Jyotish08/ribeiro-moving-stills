import { ExternalLink } from "lucide-react";
import type { MediaGroupBlock as MediaGroupData, MediaItem } from "@/data/logs";

function Media({ item }: { item: MediaItem }) {
  if (item.kind === "image") return <img src={item.src} alt={item.alt || ""} loading="lazy" className="max-h-[72vh] w-full bg-[#F5F5F5] object-contain" />;
  if (item.kind === "video") return <video src={item.src} poster={item.poster} aria-label={item.alt} controls muted={item.autoplayLoop} autoPlay={item.autoplayLoop} loop={item.autoplayLoop} playsInline className="max-h-[72vh] w-full bg-black" />;
  return (
    <div className="border border-[#E5E5E5]">
      <div className="flex items-center justify-between gap-4 border-b border-[#E5E5E5] px-3 py-2 text-xs text-[#666666]">
        <span className="truncate">{item.title || item.url}</span>
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#111111]">Open <ExternalLink size={12} /></a>
      </div>
      <iframe src={item.url} title={item.title || "Embedded site"} sandbox="allow-scripts allow-same-origin allow-forms" referrerPolicy="no-referrer" loading="lazy" className="aspect-[16/10] w-full border-0" />
    </div>
  );
}

export function MediaGroupBlock({ block }: { block: MediaGroupData }) {
  const rail = block.layout === "rail";
  return (
    <section className={rail ? "flex snap-x gap-5 overflow-x-auto px-[max(1.5rem,calc((100vw-960px)/2))] pb-4" : "mx-auto max-w-[960px] space-y-8 px-6"}>
      {block.items.map((item) => (
        <figure key={item.id} className={rail ? "w-[min(82vw,760px)] shrink-0 snap-center" : ""}>
          <Media item={item} />
          {item.caption && <figcaption className="mt-2 text-xs text-[#666666]">{item.caption}</figcaption>}
        </figure>
      ))}
    </section>
  );
}
