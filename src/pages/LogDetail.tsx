import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, Pencil } from "lucide-react";
import { LogsLayout } from "@/components/logs/LogsLayout";
import { ProseBlock } from "@/components/logs/ProseBlock";
import { MediaGroupBlock } from "@/components/logs/MediaGroupBlock";
import { LogEditor } from "@/components/logs/LogEditor";
import { useLog } from "@/data/logStore";
import type { LogEntry } from "@/data/logs";

export default function LogDetail() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { log, ready, saveLog, deleteLog } = useLog(slug);

  const [isEditing, setIsEditing] = useState(() => searchParams.get("edit") === "1");
  const [draft, setDraft] = useState<LogEntry | null>(null);

  useEffect(() => {
    if (log) {
      setDraft(log);
    }
  }, [log]);

  const handleToggleEdit = async () => {
    if (isEditing && draft) {
      const saved = await saveLog(draft);
      if (saved.slug !== slug) {
        navigate(`/logs/${saved.slug}`, { replace: true });
      } else if (searchParams.has("edit")) {
        searchParams.delete("edit");
        setSearchParams(searchParams, { replace: true });
      }
      setIsEditing(false);
    } else {
      setIsEditing(true);
    }
  };

  const handleDraftChange = (updated: LogEntry) => {
    setDraft(updated);
    saveLog(updated).catch(() => {});
  };

  const handleDelete = async () => {
    if (!log) return;
    await deleteLog(log.id);
    navigate("/logs");
  };

  if (!ready) {
    return (
      <LogsLayout backTo={{ label: "← Logs", to: "/logs" }}>
        <div className="max-w-[520px] mx-auto px-6 pt-32 text-sm text-[#888888]">
          Loading…
        </div>
      </LogsLayout>
    );
  }

  if (!log || !draft) {
    return (
      <LogsLayout backTo={{ label: "← Logs", to: "/logs" }}>
        <div className="max-w-[520px] mx-auto px-6 pt-32 space-y-4">
          <h1
            className="text-[17px] font-semibold text-[#111111]"
            style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
          >
            Log not found
          </h1>
          <p className="text-[15px] text-[#666666]">
            This entry does not exist in local storage.
          </p>
          <Link
            to="/logs"
            className="inline-block text-sm text-[#111111] underline underline-offset-4 decoration-[#CCCCCC] hover:decoration-[#111111]"
          >
            Return to Logs
          </Link>
        </div>
      </LogsLayout>
    );
  }

  return (
    <LogsLayout
      backTo={{ label: "← Logs", to: "/logs" }}
      rightAction={
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="text-xs text-[#888888] hover:text-[#111111] transition-colors px-2 py-1"
          >
            ARA
          </Link>
          <button
            type="button"
            onClick={handleToggleEdit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 py-1.5 text-sm text-[#111111] hover:border-[#111111] transition-colors"
          >
            {isEditing ? (
              <>
                <Check size={14} aria-hidden />
                <span>Read</span>
              </>
            ) : (
              <>
                <Pencil size={13} aria-hidden />
                <span>Edit</span>
              </>
            )}
          </button>
        </div>
      }
    >
      {isEditing ? (
        <LogEditor
          entry={draft}
          onChange={handleDraftChange}
          onDelete={handleDelete}
        />
      ) : (
        <article>
          {/* Centered Editorial Header */}
          <header className="max-w-[520px] mx-auto px-6 pt-28 sm:pt-36 pb-10">
            <div className="flex items-baseline justify-between gap-4">
              <h1
                className="text-[17px] sm:text-[18px] font-semibold tracking-[-0.015em] text-[#111111]"
                style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
              >
                {draft.title || "Untitled Log"}
              </h1>
              <time
                dateTime={draft.date}
                className="text-[13px] text-[#666666] tabular-nums shrink-0"
              >
                {draft.date}
              </time>
            </div>
            {draft.subtitle && (
              <p className="mt-2 text-[15px] leading-[1.6] tracking-[-0.01em] text-[#666666]">
                {draft.subtitle}
              </p>
            )}
          </header>

          {/* Ordered Content Blocks */}
          <div className="space-y-12 sm:space-y-16">
            {draft.blocks.map((block) =>
              block.type === "prose" ? (
                <ProseBlock key={block.id} content={block.content} />
              ) : (
                <MediaGroupBlock key={block.id} block={block} />
              ),
            )}
          </div>
        </article>
      )}
    </LogsLayout>
  );
}
