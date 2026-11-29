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
    label: "Code / Build",
    badge: "SYS // CODE",
    titlePlaceholder: "Solved a hard graph problem",
    drivePrompt: "What architectural constraint clicked, or what bug finally yielded?",
    legacyMedium: "web-ui",
    defaultSurface: "specimen",
  },
  STUDY_PROOF: {
    id: "STUDY_PROOF",
    label: "Study / Proof",
    badge: "LOG // PROOF",
    titlePlaceholder: "Convergence proof for local-first sync",
    drivePrompt: "What theorem, mental model, or empirical observation shifted?",
    legacyMedium: "web-ui",
    defaultSurface: "specimen",
  },
  WRITING: {
    id: "WRITING",
    label: "Writing / Essay",
    badge: "TXT // ESSAY",
    titlePlaceholder: "Notes on slow software & memory",
    drivePrompt: "What thesis or sentence demanded to be written down right now?",
    legacyMedium: "traditional-digital",
    defaultSurface: "specimen",
  },
  AUDIO_MUSIC: {
    id: "AUDIO_MUSIC",
    label: "Audio / Music",
    badge: "WAV // SOUND",
    titlePlaceholder: "Late-night tape loop in F minor",
    drivePrompt: "What texture, rhythm, or harmonic tension were you chasing?",
    legacyMedium: "ai-video",
    defaultSurface: "specimen",
  },
  VISUAL: {
    id: "VISUAL",
    label: "Visual / Form",
    badge: "VIS // FORM",
    titlePlaceholder: "Study in brutalist shadow & grain",
    drivePrompt: "What visual tension, light, or composition pulled you in?",
    legacyMedium: "ai-image",
    defaultSurface: "visual",
  },
  SPARK: {
    id: "SPARK",
    label: "Spark / Hypothesis",
    badge: "RAW // SPARK",
    titlePlaceholder: "Unfinished hypothesis on attention",
    drivePrompt: "What raw intuition or open question do you want to lock before it fades?",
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
