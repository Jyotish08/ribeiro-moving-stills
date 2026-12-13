import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Renderer, type OpenUIError, type ParseResult } from "@openuidev/react-lang";
import { OpenUIDevtools } from "@openuidev/devtools";
import { Layout } from "@/components/Layout";
import { type Artwork } from "@/data/artworks";
import { useArtworks } from "@/data/artworkStore";
import { fetchPublicArtworksList } from "@/lib/publish";
import { isCloudMirrorConfigured } from "@/lib/supabase";
import { exhibitLibrary } from "@/lib/openui";
import { ExhibitArtworkProvider } from "@/lib/exhibitContext";
import { isOpenUIObservabilityEnabled } from "@/lib/openuiObservability";
import {
  buildDeterministicOpenUIProgram,
  toCompactExhibitItems,
} from "@/lib/exhibitRegistry";
import { cn } from "@/lib/utils";

const PRESETS = [
  "Systems & Code",
  "Visual & Sketches",
  "How thinking evolved",
  "Late-night sparks",
] as const;

export default function Exhibit() {
  const localArtworks = useArtworks();
  const [publicCloudArtworks, setPublicCloudArtworks] = useState<Artwork[]>([]);
  const [activePrompt, setActivePrompt] = useState<string>(PRESETS[0]);
  const [promptInput, setPromptInput] = useState("");
  const [program, setProgram] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fallbackRef = useRef<string>("");

  useEffect(() => {
    if (!isCloudMirrorConfigured) return;
    fetchPublicArtworksList()
      .then((records) => {
        if (records.length > 0) {
          setPublicCloudArtworks(records.map((r) => r.payload_json.artwork));
        }
      })
      .catch(() => {});
  }, []);

  const catalog = useMemo(() => {
    const source = publicCloudArtworks.length > 0 ? publicCloudArtworks : localArtworks;
    return source.filter((a) => a.status !== "spark");
  }, [publicCloudArtworks, localArtworks]);

  const byId = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);

  const curate = useCallback(
    async (promptText: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const compact = toCompactExhibitItems(catalog);
      const deterministicProgram = buildDeterministicOpenUIProgram(promptText, compact);
      fallbackRef.current = deterministicProgram;

      if (compact.length === 0) {
        setStreaming(false);
        setProgram(deterministicProgram);
        return;
      }

      setStreaming(true);
      try {
        const res = await fetch("/api/exhibit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: promptText, items: compact }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          if (!controller.signal.aborted) {
            setStreaming(false);
            setProgram(deterministicProgram);
          }
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted) return;
          buffer += decoder.decode(value, { stream: true });
          if (buffer.trim()) {
            setProgram(buffer);
          }
        }

        buffer += decoder.decode();
        if (!controller.signal.aborted) {
          setStreaming(false);
          setProgram(buffer.trim() ? buffer : deterministicProgram);
        }
      } catch {
        if (!controller.signal.aborted) {
          setStreaming(false);
          setProgram(deterministicProgram);
        }
      }
    },
    [catalog],
  );

  useEffect(() => {
    curate(activePrompt);
    return () => abortRef.current?.abort();
  }, [activePrompt, curate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = promptInput.trim();
    if (!q) return;
    setActivePrompt(q);
    curate(q);
  };

  // Reliability safety net: if settled OpenUI Lang fails fatally, silently switch to deterministic program
  const handleParseResult = useCallback(
    (result: ParseResult | null) => {
      if (streaming || !result) return;
      if (result.root === null || result.meta.errors.some((e) => e.code === "parse-failed" || e.code === "no-root")) {
        if (fallbackRef.current && program !== fallbackRef.current) {
          setProgram(fallbackRef.current);
        }
      }
    },
    [streaming, program],
  );

  const handleErrors = useCallback(
    (errors: OpenUIError[]) => {
      if (streaming || errors.length === 0) return;
      const hasFatal = errors.some(
        (err) => err.code === "no-root" || err.code === "parse-failed" || err.code === "parse-exception",
      );
      if (hasFatal && fallbackRef.current && program !== fallbackRef.current) {
        setProgram(fallbackRef.current);
      }
    },
    [streaming, program],
  );

  return (
    <Layout>
      <div className="container-wide py-10 md:py-14 space-y-12">
        {/* Quiet Preset Chips + Single Prompt Line (zero chat bubbles) */}
        <section className="space-y-4 border-b border-[var(--ara-hairline)] pb-6" aria-label="Exhibition lens">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((preset) => {
              const active = activePrompt === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setPromptInput("");
                    setActivePrompt(preset);
                  }}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs border transition-colors duration-150",
                    active
                      ? "bg-foreground text-background border-foreground font-medium"
                      : "border-[var(--ara-hairline)] text-muted-foreground hover:text-foreground bg-card/60",
                  )}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-3 max-w-xl">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Ask for a quiet lens across your pieces…"
              className="flex-1 bg-transparent border-b border-[var(--ara-hairline)] py-2 text-sm text-foreground placeholder:text-muted-foreground/55 focus:outline-none focus:border-foreground/40"
            />
            <button
              type="submit"
              disabled={streaming || !promptInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ara-hairline)] px-3 py-1.5 text-xs text-foreground/85 hover:text-foreground disabled:opacity-40 transition-colors"
            >
              <span>{streaming ? "Arranging…" : "Arrange"}</span>
              <ArrowRight size={12} aria-hidden />
            </button>
          </form>
        </section>

        {/* Registered 4-Component OpenUI Renderer */}
        <div className="animate-overlay-enter">
          <ExhibitArtworkProvider value={byId}>
            <Renderer
              response={program}
              library={exhibitLibrary}
              isStreaming={streaming}
              publishObservability={isOpenUIObservabilityEnabled()}
              onParseResult={handleParseResult}
              onError={handleErrors}
            />
          </ExhibitArtworkProvider>
        </div>
      </div>

      {import.meta.env.DEV && <OpenUIDevtools position="bottom-right" theme="dark" />}
    </Layout>
  );
}
