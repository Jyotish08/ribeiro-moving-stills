import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface LiveSiteFrameProps {
  url: string;
  title: string;
  /** Shown when the creator or visitor switches to the screenshot, or the site blocks embedding. */
  fallback: ReactNode;
}

/** A live website inside a quiet browser frame, with a switch back to the screenshot. */
export function LiveSiteFrame({ url, title, fallback }: LiveSiteFrameProps) {
  const [view, setView] = useState<"live" | "screenshot">("live");
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setSlow(false);
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, [url]);

  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    /* keep raw */
  }

  const tab = (v: "live" | "screenshot", label: string) => (
    <button
      type="button"
      onClick={() => setView(v)}
      aria-pressed={view === v}
      className={cn(
        "text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        view === v ? "bg-foreground text-background border-foreground" : "border-separator text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );

  return (
    <figure className="border border-separator">
      <div className="flex flex-wrap items-center gap-3 border-b border-separator px-4 py-3">
        <span className="flex gap-1.5" aria-hidden>
          <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
          <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
          <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
        </span>
        <span className="flex-1 min-w-0 truncate text-xs text-muted-foreground tabular-nums">{host}</span>
        <div className="flex items-center gap-2">
          {tab("live", "Live")}
          {tab("screenshot", "Screenshot")}
        </div>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs uppercase tracking-widest text-foreground hover-highlight"
        >
          Open live site <ArrowUpRight size={14} aria-hidden />
        </a>
      </div>

      {view === "live" ? (
        <div className="relative aspect-[16/10] bg-muted">
          {!loaded && (
            <p className="absolute inset-0 flex items-center justify-center text-xs uppercase tracking-widest text-muted-foreground">
              Loading live site…
            </p>
          )}
          <iframe
            src={url}
            title={`${title} — live site`}
            sandbox="allow-scripts allow-same-origin allow-forms"
            referrerPolicy="no-referrer"
            loading="lazy"
            onLoad={() => setLoaded(true)}
            className="relative w-full h-full border-0 bg-background"
          />
        </div>
      ) : (
        fallback
      )}

      {view === "live" && (
        <figcaption className={cn("px-4 py-3 text-xs border-t border-separator", slow && !loaded ? "text-foreground" : "text-muted-foreground")}>
          Blank or refusing to connect? Some sites block being shown inside other pages —{" "}
          <button type="button" onClick={() => setView("screenshot")} className="underline underline-offset-2 hover-highlight">
            view the screenshot
          </button>{" "}
          or open the live site.
        </figcaption>
      )}
    </figure>
  );
}
