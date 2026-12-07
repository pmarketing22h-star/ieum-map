/**
 * Post-login routing: first members → onboarding hook; returning → map.
 * Profile flag (`onboarding_completed_at`) wins when SQL 006 is applied.
 * Soft localStorage fallback until then — never stores Google email.
 */

import type { MemberProfileStub } from "./profile";

function softKey(userId: string): string {
  return `ieum-map-onboarded:${userId}`;
}

export function isOnboardingSoftComplete(userId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(softKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingSoftComplete(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(softKey(userId), "1");
  } catch {
    /* ignore quota */
  }
}

/**
 * Where to send the member after Google callback / login.
 * Returning users (flag set) → `/`. First login → `/onboarding`.
 */
export function resolvePostAuthPath(
  profile: MemberProfileStub | null,
  userId: string,
): string {
  if (profile?.onboardingCompleted) return "/";
  if (isOnboardingSoftComplete(userId)) return "/";
  return "/onboarding";
}
