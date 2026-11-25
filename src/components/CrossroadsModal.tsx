import { useState } from "react";
import type { Artwork } from "@/data/artworks";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { MediaPreview } from "./MediaPreview";
import { MediumBadge } from "./MediumBadge";
import { VoiceMemoPlayer } from "./VoiceMemoPlayer";

interface CrossroadsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parent: Artwork;
  directions: Artwork[];
}

export function CrossroadsModal({ open, onOpenChange, parent, directions }: CrossroadsModalProps) {
  const [leftId, setLeftId] = useState(directions[0]?.id);
  const [rightId, setRightId] = useState(directions[1]?.id);
  const left = directions.find((a) => a.id === leftId) ?? directions[0];
  const right = directions.find((a) => a.id === rightId && a.id !== left?.id) ?? directions.find((a) => a.id !== left?.id);
  if (!left || !right) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[calc(100%-2rem)] max-h-[90dvh] overflow-y-auto border-separator rounded-none p-5 md:p-8" onPlayCapture={(event) => {
        const active = event.target;
        if (!(active instanceof HTMLAudioElement)) return;
        event.currentTarget.querySelectorAll("audio").forEach((audio) => { if (audio !== active) audio.pause(); });
      }}>
        <DialogHeader>
          <DialogTitle className="font-display text-3xl">Crossroads</DialogTitle>
          <DialogDescription>Directions from {parent.title}</DialogDescription>
        </DialogHeader>
        <div className="border-b border-separator pb-6 space-y-3">
          <p className="text-label">Root / Parent · Recorded when made</p>
          <VoiceMemoPlayer seed={`root-${parent.id}`} audioUrl={parent.audioUrl} audioMeta={parent.audioMeta} sealedUntil={parent.sealedUntil} size="compact" label={`${parent.title} original memo`} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
          {[left, right].map((direction, index) => (
            <div key={`${index}-${direction.id}`} className="min-w-0 space-y-4">
              <label className="block text-label" htmlFor={`direction-${index}`}>Direction {index + 1}</label>
              <select id={`direction-${index}`} value={direction.id} onChange={(e) => index === 0 ? setLeftId(e.target.value) : setRightId(e.target.value)} className="w-full border-b border-separator bg-background text-foreground py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {directions.filter((a) => a.id !== (index === 0 ? right.id : left.id)).map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
              </select>
              <div className="relative aspect-[4/3] overflow-hidden bg-muted"><MediaPreview preview={direction.mediaPreview} mode="background" /></div>
              <div className="flex flex-wrap gap-2 items-center text-muted-foreground"><MediumBadge medium={direction.medium} />{direction.emotionTag && <span className="text-label">{direction.emotionTag}</span>}</div>
              <p className="text-sm text-muted-foreground break-words min-h-10">{direction.branchNote || "A new direction."}</p>
              <p className="text-label">Recorded when made</p>
              <VoiceMemoPlayer seed={`direction-${direction.id}`} audioUrl={direction.audioUrl} audioMeta={direction.audioMeta} sealedUntil={direction.sealedUntil} size="compact" label={`${direction.title} memo`} />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}