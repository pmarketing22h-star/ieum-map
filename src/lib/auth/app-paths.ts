/**
 * Phase 7.6/7.7/8.3 — canonical app routes + open-redirect-safe path sanitizer.
 * HOME at `/home`; CLUB hub at `/clubs`; map at `/map`.
 */

export const APP_PATHS = {
  landing: "/",
  map: "/map",
  home: "/home",
  my: "/my",
  forYou: "/for-you",
  club: "/clubs",
  /** Legacy Phase 7.7 path — redirect target allowlist only. */
  clubLegacy: "/club",
  onboarding: "/onboarding",
  login: "/login",
  authCallback: "/auth/callback",
} as const;

const MAP_DEEP_LINK_KEYS = ["event", "place", "room"] as const;

function isAllowedPathname(pathname: string): boolean {
  if (pathname === APP_PATHS.landing) return true;
  if (pathname === APP_PATHS.map) return true;
  if (pathname === APP_PATHS.home) return true;
  if (pathname === APP_PATHS.my) return true;
  if (pathname === APP_PATHS.forYou) return true;
  if (pathname === APP_PATHS.club) return true;
  if (pathname === APP_PATHS.clubLegacy) return true;
  if (pathname === APP_PATHS.onboarding) return true;
  if (pathname === APP_PATHS.login) return true;
  if (pathname.startsWith("/auth/")) return true;
  if (/^\/room\/[A-Za-z0-9_-]+$/.test(pathname)) return true;
  // Phase 8.4 — club detail (UUID).
  if (
    /^\/clubs\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      pathname,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Allow only same-origin relative app paths. Rejects `//…`, schemes, and
 * unknown routes. Optional map deep-link query keys are preserved when present.
 */
export function safeAppPath(
  raw: string,
  fallback: string = APP_PATHS.map,
): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) {
    return fallback;
  }
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.includes("://") || raw.includes("\\") || /[\u0000-\u001f]/.test(raw)) {
    return fallback;
  }

  let url: URL;
  try {
    url = new URL(raw, "https://ieum.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "https://ieum.invalid") return fallback;
  if (!isAllowedPathname(url.pathname)) return fallback;

  if (url.pathname === APP_PATHS.map || url.pathname === APP_PATHS.landing) {
    const q = new URLSearchParams();
    for (const key of MAP_DEEP_LINK_KEYS) {
      const value = url.searchParams.get(key);
      if (!value) continue;
      if (value.length > 200) continue;
      if (!/^[\w.:%-]+$/u.test(value)) continue;
      q.set(key, value);
    }
    const qs = q.toString();
    return qs ? `${url.pathname}?${qs}` : url.pathname;
  }

  return url.pathname;
}

/** Build `/map?event=` / `?place=` / `?room=` deep-links. */
export function mapDeepLink(
  kind: "event" | "place" | "room",
  id: string,
): string {
  const q = new URLSearchParams();
  q.set(kind, id);
  return `${APP_PATHS.map}?${q.toString()}`;
}

/**
 * Legacy `/?event=` · `/?place=` · `/?room=` → `/map?…`.
 * Returns null when no map deep-link query is present.
 */
export function legacyRootMapRedirect(
  searchParams:
    | URLSearchParams
    | { get: (key: string) => string | null }
    | Record<string, string | string[] | undefined>,
): string | null {
  const read = (key: string): string | null => {
    if (
      searchParams &&
      typeof searchParams === "object" &&
      "get" in searchParams &&
      typeof searchParams.get === "function"
    ) {
      return searchParams.get(key);
    }
    const raw = (searchParams as Record<string, string | string[] | undefined>)[
      key
    ];
    if (Array.isArray(raw)) return raw[0] ?? null;
    return raw ?? null;
  };

  const event = read("event");
  const place = read("place");
  const room = read("room");
  if (!event && !place && !room) return null;

  const q = new URLSearchParams();
  if (event) q.set("event", event);
  if (place) q.set("place", place);
  if (room) q.set("room", room);
  return safeAppPath(`${APP_PATHS.map}?${q.toString()}`, APP_PATHS.map);
}
