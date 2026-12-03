/** Max length for cover_url stored on rooms */
export const COVER_URL_MAX_LENGTH = 2048;

/**
 * Accept:
 * - same-origin demo paths `/covers/...`
 * - https URLs under this project's Supabase Storage host
 * - any https://*.supabase.co/storage/v1/object/public/room-covers/...
 */
export function isAllowedCoverUrl(value: string): boolean {
  const url = value.trim();
  if (!url || url.length > COVER_URL_MAX_LENGTH) return false;
  if (url.startsWith("/covers/") && !url.includes("..") && !url.includes("//")) {
    return true;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  const pathOk = /\/storage\/v1\/object\/public\/room-covers\//.test(
    parsed.pathname,
  );
  if (!pathOk) return false;

  const host = parsed.hostname.toLowerCase();
  if (host.endsWith(".supabase.co")) return true;

  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (envUrl) {
    try {
      const expected = new URL(envUrl).hostname.toLowerCase();
      if (host === expected) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}
