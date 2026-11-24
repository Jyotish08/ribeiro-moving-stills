import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { AiRecipe } from "@/data/artworks";
import { cn } from "@/lib/utils";

const ROWS: { key: keyof AiRecipe; label: string }[] = [
  { key: "model", label: "Model / Medium tools" },
  { key: "prompt", label: "Prompt / Key settings" },
  { key: "tools", label: "Workflow notes" },
];

export function hasRecipe(recipe: AiRecipe | undefined): recipe is AiRecipe {
  return !!recipe && ROWS.some((r) => recipe[r.key]?.trim());
}

/** Provenance drawer, closed by default so it doesn't pull focus from the memo. */
export function AiRecipeDrawer({ recipe }: { recipe: AiRecipe }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-b border-separator">
      <CollapsibleTrigger className="w-full flex items-center justify-between py-5 text-label hover-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span>Craft &amp; AI Recipe</span>
        <ChevronDown size={16} aria-hidden className={cn("transition-transform duration-300", open && "rotate-180")} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <dl className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8">
          {ROWS.filter((r) => recipe[r.key]?.trim()).map((r) => (
            <div key={r.key} className={cn(r.key === "prompt" && "md:col-span-2")}>
              <dt className="text-label mb-2">{r.label}</dt>
              <dd
                className={cn(
                  "text-sm whitespace-pre-wrap break-words",
                  r.key === "prompt" ? "font-mono text-foreground/90 border-l-2 border-accent pl-4" : "text-muted-foreground",
                )}
              >
                {recipe[r.key]}
              </dd>
            </div>
          ))}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  );
}
