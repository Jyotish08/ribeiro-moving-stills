export type LinkPlatform = "youtube" | "github" | "instagram" | "linkedin" | "x" | "web";

export interface LinkMeta {
  url: string;
  domain: string;
  platform: LinkPlatform;
  title: string;
  needsCustomLabel: boolean;
}

export function detectLinkPlatform(rawUrl: string): { platform: LinkPlatform; domain: string } {
  try {
    const parsed = new URL(rawUrl);
    const domain = parsed.hostname.replace(/^www\./i, "");
    const h = domain.toLowerCase();
    if (h === "youtube.com" || h === "m.youtube.com" || h === "youtu.be") {
      return { platform: "youtube", domain };
    }
    if (h === "github.com" || h.endsWith(".github.com")) {
      return { platform: "github", domain };
    }
    if (h === "instagram.com" || h.endsWith(".instagram.com")) {
      return { platform: "instagram", domain };
    }
    if (h === "linkedin.com" || h.endsWith(".linkedin.com")) {
      return { platform: "linkedin", domain };
    }
    if (h === "x.com" || h === "twitter.com" || h.endsWith(".twitter.com")) {
      return { platform: "x", domain };
    }
    return { platform: "web", domain };
  } catch {
    return { platform: "web", domain: rawUrl };
  }
}

function defaultLabelForPlatform(platform: LinkPlatform, domain: string): string {
  if (platform === "instagram") return "Instagram post";
  if (platform === "linkedin") return "LinkedIn post";
  if (platform === "x") return "Post on X";
  return domain;
}

/**
 * Resolves link metadata. Social walls (Instagram, LinkedIn, X) return
 * immediately client-side so login-wall titles never appear and the user
 * can edit the pill label in one click.
 */
export async function fetchLinkMeta(rawUrl: string): Promise<LinkMeta> {
  const { platform, domain } = detectLinkPlatform(rawUrl);

  if (platform === "instagram" || platform === "linkedin" || platform === "x") {
    return {
      url: rawUrl,
      domain,
      platform,
      title: defaultLabelForPlatform(platform, domain),
      needsCustomLabel: true,
    };
  }

  try {
    const res = await fetch(`/api/link-meta?url=${encodeURIComponent(rawUrl)}`);
    if (!res.ok) throw new Error("Failed");
    const data = (await res.json()) as Partial<LinkMeta>;
    return {
      url: data.url || rawUrl,
      domain: data.domain || domain,
      platform: data.platform || platform,
      title: data.title?.trim() || domain,
      needsCustomLabel: Boolean(data.needsCustomLabel),
    };
  } catch {
    return {
      url: rawUrl,
      domain,
      platform,
      title: domain,
      needsCustomLabel: true,
    };
  }
}
