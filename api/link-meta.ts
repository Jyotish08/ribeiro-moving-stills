import type { IncomingMessage, ServerResponse } from "node:http";
import dns from "node:dns/promises";
import net from "node:net";

const MAX_RESPONSE_BYTES = 256 * 1024; // 256 KB cap
const FETCH_TIMEOUT_MS = 4000;

export interface LinkMetaResponse {
  url: string;
  domain: string;
  platform: "youtube" | "github" | "instagram" | "linkedin" | "x" | "web";
  title: string;
  needsCustomLabel: boolean;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export function detectPlatform(hostname: string): LinkMetaResponse["platform"] {
  const h = hostname.toLowerCase().replace(/^www\./, "");
  if (h === "youtube.com" || h === "m.youtube.com" || h === "youtu.be") return "youtube";
  if (h === "github.com" || h.endsWith(".github.com")) return "github";
  if (h === "instagram.com" || h.endsWith(".instagram.com")) return "instagram";
  if (h === "linkedin.com" || h.endsWith(".linkedin.com")) return "linkedin";
  if (h === "x.com" || h === "twitter.com" || h.endsWith(".twitter.com")) return "x";
  return "web";
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, "");
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice("::ffff:".length);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(ip)) return true;
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".arpa")
  ) {
    throw new Error("Local or private hostnames are blocked.");
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error("Private IP addresses are blocked.");
    }
    return parsed;
  }

  let resolved: Array<{ address: string }>;
  try {
    resolved = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error("Could not resolve host.");
  }

  if (!resolved.length || resolved.some((entry) => isBlockedIp(entry.address))) {
    throw new Error("Host resolved to a blocked private address.");
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/\s+/g, " ")
    .trim();
}

function extractTitleFromHtml(html: string): string {
  const ogMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["'][^>]*>/i);
  if (ogMatch?.[1]) return decodeHtmlEntities(ogMatch[1]);

  const twMatch =
    html.match(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["'][^>]*>/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:title["'][^>]*>/i);
  if (twMatch?.[1]) return decodeHtmlEntities(twMatch[1]);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) return decodeHtmlEntities(titleMatch[1]);

  return "";
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        if (remaining <= 0) break;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(slice);
        total += slice.byteLength;
        if (total >= maxBytes) break;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function safeFetch(url: URL): Promise<Response> {
  let current = url;
  for (let hops = 0; hops < 3; hops++) {
    const res = await fetch(current.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "ARA-Studio-Metadata/1.0",
        Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      current = await assertSafePublicUrl(new URL(loc, current).toString());
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects.");
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const maybeReq = req as IncomingMessage & { body?: unknown };
  if (maybeReq.body && typeof maybeReq.body === "object") {
    return maybeReq.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

export async function resolveLinkMeta(rawUrl: string): Promise<LinkMetaResponse> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const domain = safeUrl.hostname.replace(/^www\./i, "");
  const platform = detectPlatform(domain);

  // Social platforms put scrapers behind login walls; skip remote fetch and allow inline label edit.
  if (platform === "instagram" || platform === "linkedin" || platform === "x") {
    return {
      url: safeUrl.toString(),
      domain,
      platform,
      title: "",
      needsCustomLabel: true,
    };
  }

  if (platform === "youtube") {
    try {
      const oembedUrl = new URL("https://www.youtube.com/oembed");
      oembedUrl.searchParams.set("url", safeUrl.toString());
      oembedUrl.searchParams.set("format", "json");
      const res = await fetch(oembedUrl.toString(), {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const text = await readLimitedText(res, MAX_RESPONSE_BYTES);
        const data = JSON.parse(text) as { title?: string };
        if (data.title) {
          return {
            url: safeUrl.toString(),
            domain,
            platform,
            title: data.title.trim(),
            needsCustomLabel: false,
          };
        }
      }
    } catch {
      /* fall through to standard HTML fetch */
    }
  }

  try {
    const res = await safeFetch(safeUrl);
    if (!res.ok) {
      return {
        url: safeUrl.toString(),
        domain,
        platform,
        title: domain,
        needsCustomLabel: true,
      };
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
      return {
        url: safeUrl.toString(),
        domain,
        platform,
        title: domain,
        needsCustomLabel: true,
      };
    }
    const html = await readLimitedText(res, MAX_RESPONSE_BYTES);
    const title = extractTitleFromHtml(html);
    if (platform === "github" && title) {
      return {
        url: safeUrl.toString(),
        domain,
        platform,
        title: title.replace(/^GitHub\s*-\s*/i, "").replace(/\s*·\s*GitHub$/i, "").trim(),
        needsCustomLabel: false,
      };
    }
    return {
      url: safeUrl.toString(),
      domain,
      platform,
      title: title || domain,
      needsCustomLabel: !title,
    };
  } catch {
    return {
      url: safeUrl.toString(),
      domain,
      platform,
      title: domain,
      needsCustomLabel: true,
    };
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    let rawUrl = "";
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      rawUrl = typeof body.url === "string" ? body.url : "";
    } else {
      const reqUrl = new URL(req.url || "/", "http://localhost");
      rawUrl = reqUrl.searchParams.get("url") ?? "";
    }

    if (!rawUrl.trim()) {
      sendJson(res, 400, { error: "Missing url parameter." });
      return;
    }

    const meta = await resolveLinkMeta(rawUrl.trim());
    sendJson(res, 200, meta);
  } catch (err) {
    sendJson(res, 400, { error: (err as Error).message || "Invalid request." });
  }
}
