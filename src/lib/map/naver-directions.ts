/**
 * Phase 4.5 — Naver Map directions via official URL Scheme only (no paid Maps API).
 * Docs: https://guide.ncloud-docs.com/docs/application-maps-url-scheme-vpc
 *
 * Start = omit slat/slng so the Naver app uses device current location.
 * IEUM never collects or stores user GPS for this feature.
 */

import { validateKoreaCoords } from "@/lib/events/coords";

/** Official route modes from Naver URL Scheme docs. */
export type NaverRouteMode = "public" | "car" | "walk" | "bicycle";

/** Naver scheme destination latitude window (official docs). */
const NMAP_LAT_MIN = 31.43;
const NMAP_LAT_MAX = 44.35;
const NMAP_LNG_MIN = 122.37;
const NMAP_LNG_MAX = 132.0;

/** Official install / store fallbacks from the same docs (do not invent). */
export const NAVER_MAP_PLAY_STORE =
  "market://details?id=com.nhn.android.nmap";
export const NAVER_MAP_APP_STORE =
  "http://itunes.apple.com/app/id311867728?mt=8";

export interface NaverDestination {
  lat: number;
  lng: number;
  /** Display name; URL-encoded when building schemes. */
  name?: string | null;
}

export interface NaverDirectionsUrls {
  mode: NaverRouteMode;
  /** Primary mobile scheme, e.g. nmap://route/public?... */
  nmapUrl: string;
  /** Android mobile-web Intent URL (auto Play Store if app missing). */
  androidIntentUrl: string;
  /**
   * PC / desktop: official scheme docs do not define a web directions URL.
   * Open Naver Map web search for the destination; label 「네이버 지도에서 보기」.
   */
  pcSearchUrl: string;
  appStoreUrl: string;
  playStoreUrl: string;
}

export type NaverClientKind = "desktop" | "android" | "ios" | "mobile-other";

export function isValidNaverSchemeDestination(
  lat: number,
  lng: number,
): boolean {
  // Prefer Korea-validated coords first (IEUM events/landmarks).
  if (!validateKoreaCoords(lat, lng)) return false;
  if (lat < NMAP_LAT_MIN || lat > NMAP_LAT_MAX) return false;
  if (lng < NMAP_LNG_MIN || lng > NMAP_LNG_MAX) return false;
  return true;
}

function encodeParam(value: string): string {
  return encodeURIComponent(value);
}

function buildQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

/** appname: mobile web = page URL (official docs). */
export function resolveNaverAppName(origin?: string | null): string {
  if (origin && /^https?:\/\//i.test(origin)) return origin;
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "https://ieum.map";
}

/**
 * Build nmap://route/{mode} with destination only (start = current location).
 * Returns null when destination is invalid — caller must hide the button.
 */
export function buildNaverRouteScheme(
  dest: NaverDestination,
  mode: NaverRouteMode = "public",
  appName?: string,
): string | null {
  if (!isValidNaverSchemeDestination(dest.lat, dest.lng)) return null;
  const params: Record<string, string> = {
    dlat: String(dest.lat),
    dlng: String(dest.lng),
    appname: encodeParam(resolveNaverAppName(appName)),
  };
  const name = dest.name?.trim();
  if (name) params.dname = encodeParam(name);
  return `nmap://route/${mode}?${buildQuery(params)}`;
}

/** Android Intent URL wrapping the same actionPath (official mobile-web pattern). */
export function buildNaverAndroidIntentUrl(
  dest: NaverDestination,
  mode: NaverRouteMode = "public",
  appName?: string,
): string | null {
  const nmap = buildNaverRouteScheme(dest, mode, appName);
  if (!nmap) return null;
  // nmap://route/public?... → intent://route/public?...#Intent;scheme=nmap;...
  const withoutScheme = nmap.replace(/^nmap:\/\//, "");
  return (
    `intent://${withoutScheme}` +
    "#Intent;scheme=nmap;action=android.intent.action.VIEW;" +
    "category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end"
  );
}

/**
 * PC web: Naver Map search results (not an undocumented directions deep link).
 * Official URL Scheme guide has no PC web directions format.
 */
export function buildNaverMapSearchUrl(dest: NaverDestination): string | null {
  if (!isValidNaverSchemeDestination(dest.lat, dest.lng)) return null;
  const name = dest.name?.trim();
  const query = name && name.length > 0 ? name : `${dest.lat},${dest.lng}`;
  return `https://map.naver.com/p/search/${encodeParam(query)}`;
}

export function buildNaverDirectionsUrls(
  dest: NaverDestination,
  mode: NaverRouteMode = "public",
  appName?: string,
): NaverDirectionsUrls | null {
  const nmapUrl = buildNaverRouteScheme(dest, mode, appName);
  const androidIntentUrl = buildNaverAndroidIntentUrl(dest, mode, appName);
  const pcSearchUrl = buildNaverMapSearchUrl(dest);
  if (!nmapUrl || !androidIntentUrl || !pcSearchUrl) return null;
  return {
    mode,
    nmapUrl,
    androidIntentUrl,
    pcSearchUrl,
    appStoreUrl: NAVER_MAP_APP_STORE,
    playStoreUrl: NAVER_MAP_PLAY_STORE,
  };
}

export function detectNaverClientKind(
  userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "",
): NaverClientKind {
  const ua = userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isMobile =
    isAndroid ||
    isIOS ||
    /Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  if (!isMobile) return "desktop";
  if (isAndroid) return "android";
  if (isIOS) return "ios";
  return "mobile-other";
}

export function naverDirectionsButtonLabel(kind: NaverClientKind): string {
  // PC: task-mandated label (search, not guaranteed directions).
  if (kind === "desktop") return "네이버 지도에서 보기";
  return "네이버 지도 길찾기";
}

/**
 * Open directions without storing GPS.
 * Mobile prefers public-transit nmap (or Android intent); store only if app missing.
 * Cancels iOS App Store redirect when the page hides (app likely launched).
 */
export function openNaverDirections(
  dest: NaverDestination,
  mode: NaverRouteMode = "public",
): boolean {
  const urls = buildNaverDirectionsUrls(dest, mode);
  if (!urls) return false;

  const kind = detectNaverClientKind();

  if (kind === "desktop") {
    const win = window.open(urls.pcSearchUrl, "_blank", "noopener,noreferrer");
    if (!win) window.location.assign(urls.pcSearchUrl);
    return true;
  }

  if (kind === "android") {
    // Intent URL → app if installed, else Play Store (official mobile-web path).
    window.location.href = urls.androidIntentUrl;
    return true;
  }

  if (kind === "ios") {
    openIosNmapWithStoreFallback(urls.nmapUrl, urls.appStoreUrl);
    return true;
  }

  // Other mobile: try scheme, then PC search web (no invented store URL).
  window.location.href = urls.nmapUrl;
  window.setTimeout(() => {
    if (document.visibilityState === "visible") {
      window.location.href = urls.pcSearchUrl;
    }
  }, 1600);
  return true;
}

function openIosNmapWithStoreFallback(nmapUrl: string, appStoreUrl: string) {
  const clickedAt = Date.now();
  let cancelled = false;

  const cancel = () => {
    cancelled = true;
  };

  const onHide = () => {
    // App launch typically hides/blurs the page — do not open the store.
    if (document.visibilityState === "hidden") cancel();
  };

  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", cancel);
  window.addEventListener("blur", cancel);

  window.location.href = nmapUrl;

  window.setTimeout(() => {
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", cancel);
    window.removeEventListener("blur", cancel);
    if (cancelled) return;
    // Official docs: if still here within ~2s, app likely missing → App Store.
    if (Date.now() - clickedAt < 2000 && document.visibilityState === "visible") {
      window.location.href = appStoreUrl;
    }
  }, 1500);
}
