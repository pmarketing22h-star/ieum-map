/**
 * Phase 7.2 — official image-host allowlist for member_saves.image_url + UI.
 * SQL only enforces HTTPS; host trust is app-layer (no SSRF / no arbitrary hotlink).
 * Unverified / missing → pixel fallback. Never server-fetch these URLs.
 */

/** Exact hostnames allowed for TourAPI / VisitKorea thumbs. */
const VISITKOREA_EXACT = new Set([
  "tong.visitkorea.or.kr",
  "www.visitkorea.or.kr",
  "visitkorea.or.kr",
  "cdn.visitkorea.or.kr",
]);

/** Exact hostnames for Seoul 문화행사 MAIN_IMG. */
const SEOUL_EXACT = new Set([
  "culture.seoul.go.kr",
  "www.culture.seoul.go.kr",
  "korean.visitseoul.net",
  "www.visitseoul.net",
  "visitseoul.net",
]);

/**
 * True when hostname is an official VisitKorea CDN host.
 * Exact list + controlled `*.visitkorea.or.kr` suffix (R1 contract).
 */
function isVisitKoreaHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (VISITKOREA_EXACT.has(h)) return true;
  return h.endsWith(".visitkorea.or.kr");
}

function isSeoulCultureHost(hostname: string): boolean {
  return SEOUL_EXACT.has(hostname.toLowerCase());
}

export function isAllowedSaveImageHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h) return false;
  return isVisitKoreaHost(h) || isSeoulCultureHost(h);
}

/**
 * Parse + allowlist check. Requires https: and exact/official host.
 * Returns the trimmed URL or null (caller uses pixel fallback / omits DB field).
 */
export function sanitizeSaveImageUrl(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 8 || trimmed.length > 500) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  // Align with cover-url.ts: reject embedded username/password even on allowlisted hosts.
  if (url.username || url.password) return null;
  if (!isAllowedSaveImageHost(url.hostname)) return null;
  return url.toString();
}

/** UI helper — same allowlist gate before rendering <img>. */
export function allowlistedImageSrc(
  raw: string | null | undefined,
): string | null {
  return sanitizeSaveImageUrl(raw);
}
