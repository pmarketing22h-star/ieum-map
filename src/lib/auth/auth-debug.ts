/**
 * Preview-only Auth diagnosis helpers (TEMP).
 * Never stores tokens, auth codes, cookies, emails, or secrets — step flags only.
 */

import { IEUM_AUTH_STORAGE_KEY } from "@/lib/supabase/auth-client";

export const AUTH_DEBUG_RING_KEY = "ieum-auth-debug-ring-v1";
const RING_MAX = 80;

export type AuthDebugStep = {
  t: number;
  phase: string;
  message: string;
  meta?: Record<string, string | number | boolean | null>;
};

export function isAuthDebugHost(hostname?: string): boolean {
  if (typeof window !== "undefined") {
    hostname = hostname ?? window.location.hostname;
  }
  if (!hostname) return false;
  return (
    hostname.endsWith(".vercel.app") ||
    hostname === "localhost" ||
    hostname === "127.0.0.1"
  );
}

/** Client: Preview / local only. Optional NEXT_PUBLIC_IEUM_AUTH_DEBUG=1 forces on. */
export function isAuthDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  if (process.env.NEXT_PUBLIC_IEUM_AUTH_DEBUG === "1") return true;
  return isAuthDebugHost();
}

/** Server: Vercel Preview or forced public flag. */
export function isAuthDebugServerEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_IEUM_AUTH_DEBUG === "1") return true;
  return process.env.VERCEL_ENV === "preview";
}

function sanitizeMeta(
  meta?: Record<string, string | number | boolean | null | undefined>,
): Record<string, string | number | boolean | null> | undefined {
  if (!meta) return undefined;
  const safe: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(meta)) {
    const k = key.toLowerCase();
    // Allow boolean presence flags like hasAuthCodeParam; block secret-bearing keys.
    const blocked =
      k === "code" ||
      k === "authcode" ||
      k.endsWith("token") ||
      k.includes("accesstoken") ||
      k.includes("refreshtoken") ||
      k.includes("email") ||
      k.includes("secret") ||
      k.includes("password") ||
      k.includes("authorization") ||
      k.includes("cookie") ||
      k.includes("verifier");
    if (blocked) continue;
    if (value === undefined) continue;
    safe[key] = value;
  }
  return safe;
}

export function pushAuthDebugStep(
  phase: string,
  message: string,
  meta?: Record<string, string | number | boolean | null | undefined>,
): void {
  if (typeof window === "undefined") return;
  if (!isAuthDebugEnabled()) return;
  try {
    const raw = window.sessionStorage.getItem(AUTH_DEBUG_RING_KEY);
    const ring: AuthDebugStep[] = raw ? (JSON.parse(raw) as AuthDebugStep[]) : [];
    ring.push({
      t: Date.now(),
      phase,
      message,
      meta: sanitizeMeta(meta),
    });
    while (ring.length > RING_MAX) ring.shift();
    window.sessionStorage.setItem(AUTH_DEBUG_RING_KEY, JSON.stringify(ring));
  } catch {
    /* ignore quota / private mode */
  }
}

export function readAuthDebugRing(): AuthDebugStep[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(AUTH_DEBUG_RING_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as AuthDebugStep[];
  } catch {
    return [];
  }
}

export function clearAuthDebugRing(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(AUTH_DEBUG_RING_KEY);
  } catch {
    /* ignore */
  }
}

/** Presence flags for auth storage — never returns secret values. */
export function inspectAuthStorageFlags(): {
  storageKey: string;
  localStorageAvailable: boolean;
  sessionStorageAvailable: boolean;
  authKeyPresent: boolean;
  authKeyApproxBytes: number | null;
  relatedKeyCount: number;
  relatedKeyNames: string[];
  softOnboardKeyCount: number;
} {
  const out = {
    storageKey: IEUM_AUTH_STORAGE_KEY,
    localStorageAvailable: false,
    sessionStorageAvailable: false,
    authKeyPresent: false,
    authKeyApproxBytes: null as number | null,
    relatedKeyCount: 0,
    relatedKeyNames: [] as string[],
    softOnboardKeyCount: 0,
  };
  if (typeof window === "undefined") return out;
  try {
    window.localStorage.setItem("__ieum_probe", "1");
    window.localStorage.removeItem("__ieum_probe");
    out.localStorageAvailable = true;
  } catch {
    out.localStorageAvailable = false;
  }
  try {
    window.sessionStorage.setItem("__ieum_probe", "1");
    window.sessionStorage.removeItem("__ieum_probe");
    out.sessionStorageAvailable = true;
  } catch {
    out.sessionStorageAvailable = false;
  }
  if (!out.localStorageAvailable) return out;
  try {
    const names: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const name = window.localStorage.key(i);
      if (!name) continue;
      if (name === IEUM_AUTH_STORAGE_KEY || name.startsWith(`${IEUM_AUTH_STORAGE_KEY}-`)) {
        names.push(name);
      }
      if (name.startsWith("ieum-map-onboarded:")) {
        out.softOnboardKeyCount += 1;
      }
    }
    out.relatedKeyNames = names;
    out.relatedKeyCount = names.length;
    const primary = window.localStorage.getItem(IEUM_AUTH_STORAGE_KEY);
    out.authKeyPresent = primary != null && primary.length > 0;
    out.authKeyApproxBytes = primary != null ? primary.length : null;
  } catch {
    /* ignore */
  }
  return out;
}

export function currentUrlFlags(href = typeof window !== "undefined" ? window.location.href : ""): {
  path: string;
  hasQuery: boolean;
  hasAuthCodeParam: boolean;
  hasOAuthErrorParam: boolean;
  hasHash: boolean;
} {
  try {
    const url = new URL(href);
    return {
      path: url.pathname,
      hasQuery: url.search.length > 1,
      hasAuthCodeParam: url.searchParams.has("code"),
      hasOAuthErrorParam:
        url.searchParams.has("error") || url.searchParams.has("error_description"),
      hasHash: url.hash.length > 1,
    };
  } catch {
    return {
      path: "",
      hasQuery: false,
      hasAuthCodeParam: false,
      hasOAuthErrorParam: false,
      hasHash: false,
    };
  }
}
