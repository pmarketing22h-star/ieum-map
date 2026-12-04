/** Max length for cover_url stored on rooms */
export const COVER_URL_MAX_LENGTH = 2048;

const ROOM_COVERS_PUBLIC_PREFIX =
  /\/storage\/v1\/object\/public\/room-covers\//;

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

  const pathOk = ROOM_COVERS_PUBLIC_PREFIX.test(parsed.pathname);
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

/**
 * Extract Storage object path inside `room-covers` from a public URL.
 * Returns null for demo `/covers/...` paths and non-Storage URLs.
 */
export function parseRoomCoverStoragePath(coverUrl: string): string | null {
  const url = coverUrl.trim();
  if (!url || url.startsWith("/covers/")) return null;
  if (!isAllowedCoverUrl(url)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const marker = "/storage/v1/object/public/room-covers/";
  const idx = parsed.pathname.indexOf(marker);
  if (idx < 0) return null;
  const objectPath = decodeURIComponent(
    parsed.pathname.slice(idx + marker.length),
  ).replace(/^\/+/, "");
  if (!objectPath || objectPath.includes("..")) return null;
  return objectPath;
}
