import { Image, Film, Brush, MonitorSmartphone } from "lucide-react";
import { MEDIUM_LABELS, type Medium } from "@/data/artworks";
import { cn } from "@/lib/utils";

const ICONS: Record<Medium, typeof Image> = {
  "ai-image": Image,
  "ai-video": Film,
  "traditional-digital": Brush,
  "web-ui": MonitorSmartphone,
};

interface MediumBadgeProps {
  medium: Medium;
  className?: string;
  /** "solid" uses the accent colour; "outline" stays quiet. */
  variant?: "solid" | "outline";
}

export function MediumBadge({ medium, className, variant = "outline" }: MediumBadgeProps) {
  const Icon = ICONS[medium];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[10px] md:text-xs uppercase tracking-widest px-2.5 py-1 border transition-colors duration-300",
        variant === "solid"
          ? "bg-accent text-accent-foreground border-accent"
          : "border-current",
        className,
      )}
    >
      <Icon size={12} strokeWidth={1.75} aria-hidden />
      {MEDIUM_LABELS[medium]}
    </span>
  );
}
