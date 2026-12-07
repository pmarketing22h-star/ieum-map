/**
 * Post-login routing: first members → onboarding; returning → map.
 * Phase 5.2: nickname + avatar + interest stub (stub does NOT set
 * onboarding_completed_at — that waits for Phase 5.3).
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
 * Soft-complete after nickname + avatar + interest stub — only when DB row exists.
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

/**
 * Wizard step. LocalStorage drafts alone must NOT skip nick/avatar —
 * those steps own the DB persist. Interests only after persistedToDb.
 */
export function resolveOnboardingStep(
  profile: MemberProfileStub | null,
  _userId: string,
): OnboardingStep {
  const dbReady = Boolean(
    profile?.persistedToDb && profile.nickname && profile.avatar,
  );
  if (!dbReady) {
    // Prefer server nick if any; otherwise start at nickname (even if local draft exists).
    if (!profile?.persistedToDb || !profile.nickname) return "nickname";
    if (!profile.avatar) return "avatar";
    return "nickname";
  }
  return "interests";
}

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
 * Soft-complete alone must NOT skip onboarding.
 * Require DB-persisted nickname+avatar.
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

/** Prefill helpers — local drafts OK for input values, not for skipping steps. */
export function prefillNickname(
  profile: MemberProfileStub | null,
  userId: string,
): string {
  return (
    profile?.nickname ??
    (typeof window !== "undefined" ? readLocalMemberNickname(userId) : null) ??
    ""
  );
}

export function prefillAvatar(
  profile: MemberProfileStub | null,
  userId: string,
) {
  return (
    profile?.avatar ??
    (typeof window !== "undefined" ? readLocalMemberAvatar(userId) : null)
  );
}
