/**
 * Shared external URL sanitizer for TourAPI / Seoul event links.
 * Only http/https — never javascript:, data:, or invented URLs.
 */

function decodeBasicEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function stripTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Trim common trailing junk from scraped URLs. */
function trimTrailingJunk(url: string): string {
  return url.replace(/[),.;\]}>]+$/g, "");
}

/**
 * Extract and validate a single http(s) URL from provider free text / HTML.
 * Returns absolute href or null. Never fabricates a link.
 */
export function sanitizeExternalHttpUrl(
  raw: string | null | undefined,
): string | null {
  if (raw === null || raw === undefined) return null;
  const decoded = decodeBasicEntities(String(raw)).trim();
  if (!decoded) return null;

  // Prefer href="..." inside HTML wrappers (TourAPI homepage fields).
  const hrefMatch = decoded.match(
    /href\s*=\s*["']\s*(https?:\/\/[^"'\s>]+)\s*["']/i,
  );
  const plain = stripTags(decoded);
  const searchIn = [hrefMatch?.[1] ?? "", decoded, plain]
    .filter(Boolean)
    .join(" ");

  let candidate: string | null = null;
  const httpMatch = searchIn.match(/https?:\/\/[^\s"'<>]+/i);
  if (httpMatch) {
    candidate = trimTrailingJunk(httpMatch[0]);
  } else {
    const wwwMatch = searchIn.match(/\bwww\.[^\s"'<>]+/i);
    if (wwwMatch) {
      candidate = `https://${trimTrailingJunk(wwwMatch[0])}`;
    }
  }
  if (!candidate) return null;

  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname) return null;
    if (u.hostname === "." || u.hostname.includes(" ")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** True when two sanitized URLs point at the same resource. */
export function sameExternalUrl(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = sanitizeExternalHttpUrl(a);
  const right = sanitizeExternalHttpUrl(b);
  if (!left || !right) return false;
  return left === right;
}
