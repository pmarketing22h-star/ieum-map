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
  /**
   * Mobile `dname` + PC search label — venue/address/place only.
   * Never an event title.
   */
  name?: string | null;
  /** PC map.naver.com/p/search query (place text). */
  searchQuery?: string | null;
  /** Which place field won (for tests / docs). */
  querySource?: NaverPlaceQuerySource | null;
}

/** Inputs for place-accurate Naver destinations (Phase 4.5.1). */
export interface NaverPlaceInput {
  lat: number | null | undefined;
  lng: number | null | undefined;
  /** Event title — never used for search or dname. */
  title?: string | null;
  venue?: string | null;
  address?: string | null;
  roadAddress?: string | null;
  jibunAddress?: string | null;
  district?: string | null;
  /** Landmark place name (not an event title). */
  placeName?: string | null;
}

export type NaverPlaceQuerySource =
  | "road"
  | "jibun"
  | "address"
  | "district_venue"
  | "venue"
  | "landmark";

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

function cleanPlaceText(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).replace(/\s+/g, " ").trim();
  return text.length > 0 ? text : null;
}

/** True when text looks like a real address (not a bare city name). */
export function looksLikeStreetAddress(raw: string): boolean {
  const text = raw.trim();
  if (text.length < 4) return false;
  // Reject invented/bare city-only strings.
  if (/^서울$|^부산$|^대구$|^인천$|^광주$|^대전$|^울산$|^세종$|^제주$/.test(text)) {
    return false;
  }
  return (
    /[시군구]/.test(text) ||
    /[로길동읍면]/.test(text) ||
    /\d/.test(text) ||
    text.includes("-")
  );
}

/**
 * PC search priority: road → jibun → address → district+venue → venue.
 * Landmarks: placeName. Never event title. No invented addresses.
 */
export function pickNaverPlaceQuery(
  input: NaverPlaceInput,
): { query: string; source: NaverPlaceQuerySource } | null {
  const title = cleanPlaceText(input.title);
  const road = cleanPlaceText(input.roadAddress);
  const jibun = cleanPlaceText(input.jibunAddress);
  const address = cleanPlaceText(input.address);
  const venue = cleanPlaceText(input.venue);
  const district = cleanPlaceText(input.district);
  const placeName = cleanPlaceText(input.placeName);

  const notTitle = (value: string | null): string | null => {
    if (!value) return null;
    if (title && value === title) return null;
    return value;
  };

  if (road && looksLikeStreetAddress(road)) {
    return { query: road, source: "road" };
  }
  if (jibun && looksLikeStreetAddress(jibun)) {
    return { query: jibun, source: "jibun" };
  }
  if (address && looksLikeStreetAddress(address)) {
    return { query: address, source: "address" };
  }

  const safeVenue = notTitle(venue);
  const safeDistrict = notTitle(district);
  if (safeDistrict && safeVenue) {
    return {
      query: `${safeDistrict} ${safeVenue}`,
      source: "district_venue",
    };
  }
  if (safeDistrict && !safeVenue) {
    // District alone is weak — hide unless landmark name exists.
  } else if (safeVenue) {
    return { query: safeVenue, source: "venue" };
  }

  if (placeName) {
    return { query: placeName, source: "landmark" };
  }

  return null;
}

/**
 * Mobile dname: venue → address/road/jibun → district+venue → landmark.
 * Never event title.
 */
export function pickNaverDname(input: NaverPlaceInput): string | null {
  const title = cleanPlaceText(input.title);
  const venue = cleanPlaceText(input.venue);
  const road = cleanPlaceText(input.roadAddress);
  const jibun = cleanPlaceText(input.jibunAddress);
  const address = cleanPlaceText(input.address);
  const district = cleanPlaceText(input.district);
  const placeName = cleanPlaceText(input.placeName);

  const notTitle = (value: string | null): string | null => {
    if (!value) return null;
    if (title && value === title) return null;
    return value;
  };

  const safeVenue = notTitle(venue);
  const safeDistrict = notTitle(district);
  if (safeVenue) return safeVenue;
  if (road && looksLikeStreetAddress(road)) return road;
  if (jibun && looksLikeStreetAddress(jibun)) return jibun;
  if (address && looksLikeStreetAddress(address)) return address;
  if (safeDistrict && safeVenue) return `${safeDistrict} ${safeVenue}`;
  if (safeDistrict) return safeDistrict;
  return placeName;
}

/**
 * Resolve a Naver destination from place fields.
 * Returns null when coords invalid or place text insufficient (never title-alone).
 */
export function resolveNaverDestination(
  input: NaverPlaceInput,
): NaverDestination | null {
  if (typeof input.lat !== "number" || typeof input.lng !== "number") {
    return null;
  }
  if (!isValidNaverSchemeDestination(input.lat, input.lng)) return null;

  const picked = pickNaverPlaceQuery(input);
  if (!picked) return null;

  const dname = pickNaverDname(input) ?? picked.query;
  return {
    lat: input.lat,
    lng: input.lng,
    name: dname,
    searchQuery: picked.query,
    querySource: picked.source,
  };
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
 * Official URL Scheme guide has no PC web directions / coord URL — search by place text only.
 * Never falls back to event title or bare lat,lng.
 */
export function buildNaverMapSearchUrl(dest: NaverDestination): string | null {
  if (!isValidNaverSchemeDestination(dest.lat, dest.lng)) return null;
  const query = (dest.searchQuery ?? dest.name)?.trim();
  if (!query) return null;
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
