import { Hand, MousePointer2 } from "lucide-react";

export type CardPointerMode = "interact" | "drag";

interface InteractDragPillProps {
  mode: CardPointerMode;
  onChange: (mode: CardPointerMode) => void;
}

export function InteractDragPill({ mode, onChange }: InteractDragPillProps) {
  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-full backdrop-blur-md bg-black/55 text-white p-1 shadow-sm"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      role="group"
      aria-label="Card interaction mode"
    >
      <button
        type="button"
        onClick={() => onChange("interact")}
        aria-pressed={mode === "interact"}
        title="Interact with embed / media"
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
          mode === "interact"
            ? "bg-white text-[#111111]"
            : "text-white/80 hover:text-white"
        }`}
      >
        <MousePointer2 size={12} aria-hidden />
        <span>Interact</span>
      </button>
      <button
        type="button"
        onClick={() => onChange("drag")}
        aria-pressed={mode === "drag"}
        title="Drag horizontal slider"
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
          mode === "drag"
            ? "bg-white text-[#111111]"
            : "text-white/80 hover:text-white"
        }`}
      >
        <Hand size={12} aria-hidden />
        <span>Drag</span>
      </button>
    </div>
  );
}
