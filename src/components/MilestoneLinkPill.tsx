import { useState } from "react";
import { ArrowUpRight, Check, Github, Globe, Instagram, Linkedin, Pencil, Youtube } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MilestonePillData {
  url: string;
  title: string;
  domain: string;
  platform?: string;
}

interface MilestoneLinkPillProps {
  item: MilestonePillData;
  editable?: boolean;
  onRename?: (nextTitle: string) => void;
  className?: string;
}

function PlatformIcon({ platform }: { platform?: string }) {
  if (platform === "youtube") return <Youtube size={13} className="shrink-0 opacity-75" aria-hidden />;
  if (platform === "github") return <Github size={13} className="shrink-0 opacity-75" aria-hidden />;
  if (platform === "instagram") return <Instagram size={13} className="shrink-0 opacity-75" aria-hidden />;
  if (platform === "linkedin") return <Linkedin size={13} className="shrink-0 opacity-75" aria-hidden />;
  if (platform === "x") {
    return (
      <svg viewBox="0 0 24 24" className="w-3 h-3 shrink-0 opacity-75 fill-current" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  return <Globe size={13} className="shrink-0 opacity-75" aria-hidden />;
}

export function MilestoneLinkPill({
  item,
  editable = false,
  onRename,
  className,
}: MilestoneLinkPillProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);

  const commit = () => {
    const clean = draft.trim() || item.domain;
    setEditing(false);
    setDraft(clean);
    onRename?.(clean);
  };

  if (editing && editable) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-2 rounded-[6px] bg-[#131311] text-[#ECEAE4] border border-[rgba(236,234,228,0.22)] px-3 py-1.5 text-xs",
          className,
        )}
      >
        <PlatformIcon platform={item.platform} />
        <input
          type="text"
          value={draft}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              setDraft(item.title);
              setEditing(false);
            }
          }}
          aria-label="Edit milestone label"
          className="bg-transparent text-xs text-[#ECEAE4] focus:outline-none min-w-[140px]"
        />
        <button
          type="button"
          onClick={commit}
          aria-label="Save label"
          className="text-[#A3A098] hover:text-[#ECEAE4]"
        >
          <Check size={12} aria-hidden />
        </button>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "group/pill inline-flex items-center gap-2 rounded-[6px] bg-[#131311] text-[#ECEAE4] border border-[rgba(236,234,228,0.08)] hover:border-[rgba(236,234,228,0.2)] hover:bg-[#1A1A17] px-3 py-1.5 text-xs transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] max-w-full",
        className,
      )}
    >
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 min-w-0"
      >
        <PlatformIcon platform={item.platform} />
        <span className="truncate text-[#ECEAE4]">{item.title || item.domain}</span>
        {item.domain && (
          <>
            <span className="text-[#6E6B64]" aria-hidden>·</span>
            <span className="font-mono-meta text-[11px] text-[#A3A098] shrink-0">
              {item.domain}
            </span>
          </>
        )}
        <ArrowUpRight
          size={12}
          className="shrink-0 text-[#A3A098] transition-transform duration-150 group-hover/pill:translate-x-[1px] group-hover/pill:-translate-y-[1px]"
          aria-hidden
        />
      </a>

      {editable && (
        <button
          type="button"
          onClick={() => {
            setDraft(item.title);
            setEditing(true);
          }}
          aria-label="Edit link label"
          title="Rename label"
          className="ml-0.5 text-[#6E6B64] hover:text-[#ECEAE4] transition-colors"
        >
          <Pencil size={11} aria-hidden />
        </button>
      )}
    </span>
  );
}
