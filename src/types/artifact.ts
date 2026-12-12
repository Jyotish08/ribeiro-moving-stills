import type { Medium } from "@/data/artworks";

export type ArtifactDomain =
  | "CODE_BUILD"
  | "STUDY_PROOF"
  | "WRITING"
  | "AUDIO_MUSIC"
  | "VISUAL"
  | "SPARK";

export interface ArtifactDomainMeta {
  id: ArtifactDomain;
  label: string;
  badge: string;
  titlePlaceholder: string;
  drivePrompt: string;
  legacyMedium: Medium;
  defaultSurface: "specimen" | "visual";
}

export const ARTIFACT_DOMAINS: Record<ArtifactDomain, ArtifactDomainMeta> = {
  CODE_BUILD: {
    id: "CODE_BUILD",
    label: "Code & Build",
    badge: "Code",
    titlePlaceholder: "Solved a tricky graph layout",
    drivePrompt: "What architectural constraint clicked, or what finally yielded?",
    legacyMedium: "web-ui",
    defaultSurface: "specimen",
  },
  STUDY_PROOF: {
    id: "STUDY_PROOF",
    label: "Study & Proof",
    badge: "Study",
    titlePlaceholder: "Notes on local-first sync",
    drivePrompt: "What idea, model, or observation shifted?",
    legacyMedium: "web-ui",
    defaultSurface: "specimen",
  },
  WRITING: {
    id: "WRITING",
    label: "Writing",
    badge: "Writing",
    titlePlaceholder: "Notes on slow software and memory",
    drivePrompt: "What sentence demanded to be written down right now?",
    legacyMedium: "traditional-digital",
    defaultSurface: "specimen",
  },
  AUDIO_MUSIC: {
    id: "AUDIO_MUSIC",
    label: "Sound",
    badge: "Sound",
    titlePlaceholder: "Late-night tape loop in F minor",
    drivePrompt: "What texture, rhythm, or harmonic tension were you chasing?",
    legacyMedium: "ai-video",
    defaultSurface: "specimen",
  },
  VISUAL: {
    id: "VISUAL",
    label: "Visual",
    badge: "Visual",
    titlePlaceholder: "Study in shadow and grain",
    drivePrompt: "What light, form, or composition pulled you in?",
    legacyMedium: "ai-image",
    defaultSurface: "visual",
  },
  SPARK: {
    id: "SPARK",
    label: "Spark",
    badge: "Spark",
    titlePlaceholder: "Unfinished question on attention",
    drivePrompt: "What raw intuition or open question do you want to keep before it fades?",
    legacyMedium: "web-ui",
    defaultSurface: "specimen",
  },
};

export const ARTIFACT_DOMAIN_LIST: ArtifactDomainMeta[] = [
  ARTIFACT_DOMAINS.CODE_BUILD,
  ARTIFACT_DOMAINS.STUDY_PROOF,
  ARTIFACT_DOMAINS.WRITING,
  ARTIFACT_DOMAINS.AUDIO_MUSIC,
  ARTIFACT_DOMAINS.VISUAL,
  ARTIFACT_DOMAINS.SPARK,
];

export function resolveArtifactDomain(mediumOrDomain?: string): ArtifactDomain {
  if (!mediumOrDomain) return "VISUAL";
  const upper = mediumOrDomain.trim().toUpperCase();
  if (upper in ARTIFACT_DOMAINS) {
    return upper as ArtifactDomain;
  }
  if (upper === "WEB / UI" || upper === "WEB-UI") return "CODE_BUILD";
  if (
    upper === "AI IMAGE" ||
    upper === "AI-IMAGE" ||
    upper === "AI VIDEO" ||
    upper === "AI-VIDEO" ||
    upper === "TRADITIONAL / DIGITAL" ||
    upper === "TRADITIONAL-DIGITAL"
  ) {
    return "VISUAL";
  }
  return "VISUAL";
}
