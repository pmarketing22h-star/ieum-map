/**
 * Post-login routing: first members → onboarding; returning → map.
 * Phase 5.2: nickname + avatar + interest stub (stub does NOT set
 * onboarding_completed_at — that waits for Phase 5.3).
 *
 * Prefer DB `profiles` row (Auth UUID) over localStorage for branching.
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
 * Soft flag is a UX hint only — never required to treat a member as returning.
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

/** Branch kind for post-auth / onboarding (no Phase 5.3 completion yet). */
export type MemberOnboardingKind =
  | "no_profile"
  | "interest_incomplete"
  | "complete";

/**
 * Classify member state from Auth UUID profile load.
 * - no_profile: missing DB nick and/or avatar → force wizard
 * - interest_incomplete: DB nick+avatar, onboarding_completed_at still null
 * - complete: 5.3 column set (future)
 */
export function classifyMemberOnboarding(
  profile: MemberProfileStub | null,
): MemberOnboardingKind {
  if (profile?.onboardingCompleted) return "complete";
  if (profile?.persistedToDb && profile.nickname && profile.avatar) {
    return "interest_incomplete";
  }
  return "no_profile";
}

/**
 * Wizard step. LocalStorage drafts alone must NOT skip nick/avatar —
 * those steps own the DB persist. Interests only after DB nick+avatar.
 * Existing nick is preloaded; do not restart at nickname just because
 * soft-complete / interests are unfinished.
 */
export function resolveOnboardingStep(
  profile: MemberProfileStub | null,
  _userId: string,
): OnboardingStep {
  const kind = classifyMemberOnboarding(profile);
  if (kind === "complete" || kind === "interest_incomplete") {
    return "interests";
  }
  // Partial DB / draft: keep nick if present, else start at nickname.
  if (profile?.nickname && !profile.avatar) return "avatar";
  if (profile?.persistedToDb && profile.nickname) return "avatar";
  return "nickname";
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
 * Post-login path. DB nick+avatar → map (returning / interest-incomplete).
 * Soft-complete localStorage must NOT gate map access — other browsers
 * and logout/login would otherwise re-run member onboarding.
 * No profile → /onboarding. Never treat a loading null as decided here;
 * callers must wait for Auth + profiles load first.
 */
export function resolvePostAuthPath(
  profile: MemberProfileStub | null,
  _userId: string,
): string {
  const kind = classifyMemberOnboarding(profile);
  if (kind === "complete" || kind === "interest_incomplete") return "/";
  return "/onboarding";
}

/** Prefill helpers — prefer DB, then local drafts for input values only. */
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
