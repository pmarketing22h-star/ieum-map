/**
 * Phase 10.0.1 — bridge Google OAuth started from an installed PWA.
 *
 * iOS Home Screen web apps leave `display: standalone` when navigating to
 * Google/Supabase and often finish `/auth/callback` inside Safari chrome.
 * We mark the start so the callback can show reopen guidance and keep
 * redirectTo on the installed origin (never hardcode Preview share tokens).
 */

import { isStandaloneDisplay } from "@/lib/pwa/install";

/** localStorage / sessionStorage flag — no secrets. */
export const IEUM_PWA_OAUTH_FLAG_KEY = "ieum.pwa.oauth.fromStandalone.v1";

/** Safe query on `/auth/callback` (survives Supabase appending `code`). */
export const IEUM_PWA_OAUTH_QUERY = "pwa";
export const IEUM_PWA_OAUTH_QUERY_VALUE = "1";

export function markOAuthStartedFromStandalone(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(IEUM_PWA_OAUTH_FLAG_KEY, "1");
  } catch {
    /* private mode */
  }
  try {
    window.localStorage.setItem(IEUM_PWA_OAUTH_FLAG_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearOAuthStartedFromStandalone(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(IEUM_PWA_OAUTH_FLAG_KEY);
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.removeItem(IEUM_PWA_OAUTH_FLAG_KEY);
  } catch {
    /* ignore */
  }
}

export function hasOAuthStartedFromStandaloneFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.sessionStorage.getItem(IEUM_PWA_OAUTH_FLAG_KEY) === "1") {
      return true;
    }
  } catch {
    /* ignore */
  }
  try {
    return window.localStorage.getItem(IEUM_PWA_OAUTH_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

/** True when redirectTo / callback URL carried `?pwa=1`. */
export function callbackUrlHasPwaMarker(
  href = typeof window !== "undefined" ? window.location.href : "",
): boolean {
  try {
    const url = new URL(href, "https://ieum.invalid");
    return url.searchParams.get(IEUM_PWA_OAUTH_QUERY) === IEUM_PWA_OAUTH_QUERY_VALUE;
  } catch {
    return false;
  }
}

/**
 * OAuth completed outside standalone after a PWA-started login.
 * Caller should show “reopen home icon” guidance (iOS platform limit).
 */
export function shouldShowPwaOAuthReturnGuidance(
  href = typeof window !== "undefined" ? window.location.href : "",
): boolean {
  if (typeof window === "undefined") return false;
  if (isStandaloneDisplay()) return false;
  return (
    callbackUrlHasPwaMarker(href) || hasOAuthStartedFromStandaloneFlag()
  );
}

export interface StandaloneSignals {
  displayModeStandalone: boolean;
  navigatorStandalone: boolean | null;
  combined: boolean;
}

/** For verify / callback copy — does not change auth. */
export function readStandaloneSignals(): StandaloneSignals {
  if (typeof window === "undefined") {
    return {
      displayModeStandalone: false,
      navigatorStandalone: null,
      combined: false,
    };
  }
  const displayModeStandalone = Boolean(
    window.matchMedia?.("(display-mode: standalone)")?.matches,
  );
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const navigatorStandalone =
    typeof nav.standalone === "boolean" ? nav.standalone : null;
  return {
    displayModeStandalone,
    navigatorStandalone,
    combined: isStandaloneDisplay(),
  };
}
