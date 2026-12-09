/**
 * Phase 4.6.1 — single path for opening external http(s) URLs.
 *
 * Critical: `window.open(url, "_blank", "noopener,noreferrer")` returns `null`
 * even when the new tab opens successfully (browser security). Treating that
 * null as "popup blocked" and calling `location.assign` / `location.href`
 * double-navigates: new tab + the IEUM MAP tab itself.
 *
 * These helpers never touch `window.location` / `location.assign` on the
 * current document.
 */

const HTTP_URL_RE = /^https?:\/\//i;

export function isExternalHttpUrl(url: string): boolean {
  return HTTP_URL_RE.test(url.trim());
}

/**
 * Open an http(s) URL in a new tab only.
 * Uses a programmatic `<a target="_blank" rel="noopener noreferrer">` so
 * noopener is honored without a false "blocked" → same-tab fallback.
 * Returns false when the URL is not http(s); never navigates the current tab.
 */
export function openExternalHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!isExternalHttpUrl(trimmed)) return false;
  if (typeof document === "undefined") return false;

  const anchor = document.createElement("a");
  anchor.href = trimmed;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.referrerPolicy = "no-referrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
}

/**
 * Attempt a custom URL scheme (nmap://, intent://, market://) without
 * assigning `window.location` on the IEUM MAP tab.
 *
 * Single path: gesture-friendly `<a>` click (no target=_blank). Avoids the
 * classic `location.href = scheme` navigation that replaces IEUM MAP when the
 * app is missing or the scheme is ignored.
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
