/**
 * Post-login routing: first members → onboarding; returning → map.
 * Phase 5.2: nickname + avatar + interest stub (stub does NOT set
 * onboarding_completed_at — that waits for Phase 5.3).
 * Soft localStorage fallback until SQL 006 applied — never stores Google email.
 */

import type { MemberProfileStub } from "./profile";
import {
  hasLocalProfileBasics,
  readLocalMemberAvatar,
  readLocalMemberNickname,
} from "./profile-local";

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

/**
 * Soft-complete after nickname + avatar + interest stub skip.
 * Does NOT write onboarding_completed_at (5.3 owns that).
 */
export function markOnboardingSoftComplete(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(softKey(userId), "1");
  } catch {
    /* ignore quota */
  }
}

export type OnboardingStep = "nickname" | "avatar" | "interests";

export function resolveOnboardingStep(
  profile: MemberProfileStub | null,
  userId: string,
): OnboardingStep {
  const nick =
    profile?.nickname ??
    (typeof window !== "undefined" ? readLocalMemberNickname(userId) : null);
  const avatar =
    profile?.avatar ??
    (typeof window !== "undefined" ? readLocalMemberAvatar(userId) : null);

  if (!nick) return "nickname";
  if (!avatar) return "avatar";
  return "interests";
}

/**
 * Nickname + pixel avatar required before map soft-complete counts.
 * Prefer server-persisted basics when flagged; local drafts still count for
 * wizard resume, but saves now require DB success before advancing steps.
 */
export function hasProfileBasics(
  profile: MemberProfileStub | null,
  userId: string,
): boolean {
  if (profile?.persistedToDb && profile.nickname && profile.avatar) return true;
  if (profile?.nickname && profile?.avatar) return true;
  if (profile?.profileBasicsDone) return true;
  return hasLocalProfileBasics(userId);
}

/**
 * Where to send the member after Google callback / login.
 *
 * Soft-complete alone must NOT skip onboarding (fixes 5.1.2 stub latch).
 * Require **DB-persisted** nickname+avatar (localStorage-only is not enough)
 * so logout/relogin / other browsers can load the profile.
 * Full onboarding_completed_at remains Phase 5.3 only.
 */
export function resolvePostAuthPath(
  profile: MemberProfileStub | null,
  userId: string,
): string {
  if (profile?.onboardingCompleted) return "/";
  const dbReady = Boolean(
    profile?.persistedToDb && profile.nickname && profile.avatar,
  );
  if (!dbReady) return "/onboarding";
  if (isOnboardingSoftComplete(userId)) return "/";
  return "/onboarding";
}
