import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A live, interactive recreation of the "Moodboard OS" web/UI piece.
 * Palette colours are part of the artwork itself, so they live here as data.
 */
const PALETTES = {
  Dusk: ["hsl(18 85% 62%)", "hsl(330 55% 45%)", "hsl(260 40% 30%)", "hsl(40 90% 70%)", "hsl(200 30% 20%)", "hsl(350 70% 75%)"],
  Static: ["hsl(0 0% 92%)", "hsl(0 0% 55%)", "hsl(0 0% 18%)", "hsl(66 100% 50%)", "hsl(0 0% 35%)", "hsl(0 0% 75%)"],
  Tide: ["hsl(178 70% 45%)", "hsl(310 65% 55%)", "hsl(200 80% 25%)", "hsl(170 50% 80%)", "hsl(280 40% 35%)", "hsl(190 60% 60%)"],
} as const;

type PaletteName = keyof typeof PALETTES;

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex items-center justify-between w-full gap-3 text-xs uppercase tracking-widest text-foreground/80 hover:text-foreground"
    >
      {label}
      <span className={cn("relative w-8 h-4 border transition-colors", on ? "bg-accent border-accent" : "border-separator")}>
        <span
          className={cn(
            "absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 transition-all",
            on ? "left-[18px] bg-accent-foreground" : "left-[3px] bg-muted-foreground",
          )}
        />
      </span>
    </button>
  );
}

export function MoodboardOSPreview() {
  const [palette, setPalette] = useState<PaletteName>("Tide");
  const [grain, setGrain] = useState(true);
  const [warm, setWarm] = useState(false);
  const [grid, setGrid] = useState(true);
  const [pinned, setPinned] = useState<number | null>(null);
  const colours = PALETTES[palette];

  return (
    <div className="border border-separator bg-card text-card-foreground">
      {/* Window chrome */}
      <div className="flex items-center gap-2 px-4 h-10 border-b border-separator">
        <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
        <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/40" />
        <span className="w-2.5 h-2.5 rounded-full bg-accent" />
        <span className="ml-3 text-[10px] uppercase tracking-widest text-muted-foreground">moodboard.os — live preview</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr]">
        {/* Sidebar */}
        <aside className="p-5 space-y-6 border-b md:border-b-0 md:border-r border-separator">
          <div className="space-y-2">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Palette</p>
            <div className="flex md:flex-col gap-2">
              {(Object.keys(PALETTES) as PaletteName[]).map((name) => (
                <button
                  key={name}
                  onClick={() => setPalette(name)}
                  className={cn(
                    "text-left text-sm px-3 py-1.5 border transition-colors",
                    palette === name ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Filters</p>
            <Toggle label="Grain" on={grain} onChange={setGrain} />
            <Toggle label="Warm" on={warm} onChange={setWarm} />
            <Toggle label="Grid" on={grid} onChange={setGrid} />
          </div>
        </aside>

        {/* Canvas */}
        <div className="relative p-5 md:p-8">
          <div
            className={cn("grid grid-cols-3 transition-all duration-500", grid ? "gap-3" : "gap-0")}
            style={{ filter: warm ? "sepia(0.35) saturate(1.3) hue-rotate(-12deg)" : "none" }}
          >
            {colours.map((c, i) => (
              <button
                key={`${palette}-${i}`}
                onClick={() => setPinned(pinned === i ? null : i)}
                aria-label={`Pin swatch ${i + 1}`}
                aria-pressed={pinned === i}
                className={cn(
                  "relative aspect-[4/3] transition-all duration-500",
                  pinned === i && "ring-2 ring-accent ring-offset-2 ring-offset-card z-10",
                  pinned !== null && pinned !== i && "opacity-40",
                )}
                style={{
                  background: `linear-gradient(${135 + i * 30}deg, ${c}, ${colours[(i + 2) % colours.length]})`,
                }}
              />
            ))}
          </div>
          {grain && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-25 mix-blend-overlay"
              style={{
                backgroundImage:
                  "repeating-radial-gradient(circle at 17% 32%, hsl(var(--foreground) / 0.5) 0 1px, transparent 1px 3px)",
              }}
            />
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            {pinned === null ? "Tap a swatch to pin it." : `Swatch ${pinned + 1} pinned — tap again to release.`}
          </p>
        </div>
      </div>
    </div>
  );
}
