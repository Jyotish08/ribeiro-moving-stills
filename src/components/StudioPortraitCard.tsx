import { useState } from "react";

interface StudioPortraitCardProps {
  studioName?: string;
}

export function StudioPortraitCard({ studioName = "ARA Studio" }: StudioPortraitCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = studioName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "AR";

  return (
    <div
      className="group relative w-[160px] h-[110px] rounded-[8px] overflow-hidden bg-[#131311] border border-[rgba(236,234,228,0.08)] shrink-0 transition-[width,border-radius] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:w-[110px] hover:rounded-full select-none"
      aria-label={`${studioName} portrait`}
    >
      {/* Ambient terracotta-stone + matte grain backdrop revealed on hover */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-0 transition-opacity duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100"
        style={{
          background:
            "radial-gradient(circle at 50% 38%, rgba(200, 90, 63, 0.34), rgba(26, 26, 23, 0.96) 74%)",
        }}
      />

      {/* Stationary foreground cutout centered independently of outer width morph */}
      <div className="relative z-10 w-full h-full flex items-center justify-center pointer-events-none">
        {!imgFailed ? (
          <img
            src="/portrait-cutout.png"
            alt={studioName}
            onError={() => setImgFailed(true)}
            className="h-[96px] w-[96px] object-contain object-bottom"
          />
        ) : (
          <span className="font-mono-meta text-sm tracking-tight text-[#ECEAE4]/85">
            {initials}
          </span>
        )}
      </div>
    </div>
  );
}
