/**
 * Phase 10 — PWA install helpers (standalone detection, dismiss state).
 * No Vercel tokens or absolute Preview URLs.
 */

export const IEUM_PWA_DISMISS_KEY = "ieum.pwa.install.dismissed.v1";

export type BeforeInstallPromptEventLike = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia?.("(display-mode: standalone)");
  if (mq?.matches) return true;
  // iOS Safari / Home Screen web app legacy
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (
    typeof document !== "undefined" &&
    typeof document.referrer === "string" &&
    document.referrer.startsWith("android-app://")
  ) {
    return true;
  }
  return false;
}

export function isIosLike(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop UA
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) {
    return true;
  }
  return false;
}

export function isInstallDismissed(): boolean {
  try {
    return window.localStorage.getItem(IEUM_PWA_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setInstallDismissed(): void {
  try {
    window.localStorage.setItem(IEUM_PWA_DISMISS_KEY, "1");
  } catch {
    /* ignore quota / private mode */
  }
}
