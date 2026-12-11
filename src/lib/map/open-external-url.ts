/**
 * Phase 4.6.1 R1 — helpers for non-CTA / mobile app-scheme fallbacks.
 *
 * CTAs (공식·예매 / desktop 네이버) must use a native
 * `<a target="_blank" rel="noopener noreferrer">` only — do not call these
 * from those click handlers.
 *
 * History:
 * - `window.open(..., "noopener")` returns `null` even on success → code that
 *   treated null as blocked and called `location.assign` double-navigated.
 * - Programmatic `<a target="_blank">.click()` outside a user gesture can
 *   navigate the **current** tab in Chromium — unsafe for delayed fallbacks.
 *
 * Rules: never assign `window.location` / `location.assign` on IEUM MAP;
 * never force the current tab when a popup is blocked.
 */

const HTTP_URL_RE = /^https?:\/\//i;

export function isExternalHttpUrl(url: string): boolean {
  return HTTP_URL_RE.test(url.trim());
}

/**
 * Open an http(s) URL in a new tab when no native CTA `<a>` is available
 * (e.g. delayed mobile app-missing fallback).
 *
 * Uses `window.open` and **ignores** the return value — never falls back to
 * same-tab navigation if the popup is blocked.
 */
export function openExternalHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!isExternalHttpUrl(trimmed)) return false;
  if (typeof window === "undefined") return false;

  window.open(trimmed, "_blank", "noopener,noreferrer");
  return true;
}

/**
 * Attempt a custom URL scheme (nmap://, intent://, market://) without
 * assigning `window.location` on the IEUM MAP tab.
 *
 * Gesture-friendly `<a>` click (no target=_blank). Avoids
 * `location.href = scheme` replacing IEUM MAP when the app is missing.
 */
export function tryOpenAppScheme(schemeUrl: string): void {
  if (typeof document === "undefined") return;
  const trimmed = schemeUrl.trim();
  if (!trimmed || HTTP_URL_RE.test(trimmed)) return;

  const anchor = document.createElement("a");
  anchor.href = trimmed;
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * One app-scheme attempt, then at most one http(s) fallback in a **new tab**
 * if the page is still visible (app likely missing). Cancels fallback when
 * the page hides/blurs (app likely launched). Never assigns `window.location`.
 * Delayed http fallback uses window.open with no same-tab fallback.
 */
export function openAppSchemeWithHttpFallback(
  schemeUrl: string,
  httpFallbackUrl: string | null,
  delayMs = 1500,
): void {
  let cancelled = false;

  const cancel = () => {
    cancelled = true;
  };

  const onHide = () => {
    if (document.visibilityState === "hidden") cancel();
  };

  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", cancel);
  window.addEventListener("blur", cancel);

  tryOpenAppScheme(schemeUrl);

  window.setTimeout(() => {
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", cancel);
    window.removeEventListener("blur", cancel);
    if (cancelled) return;
    if (document.visibilityState !== "visible") return;
    if (httpFallbackUrl && isExternalHttpUrl(httpFallbackUrl)) {
      openExternalHttpUrl(httpFallbackUrl);
    }
  }, delayMs);
}
