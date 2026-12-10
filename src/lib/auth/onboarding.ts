/**
 * Post-login routing: first members → onboarding; complete → HOME.
 * Phase 5.3: nick+avatar without onboarding_completed_at → interests step.
 * Phase 7.7: completed members → `/home` (map remains `/map`).
 * Prefer DB `profiles` row (Auth UUID) over localStorage for branching.
 */

import { APP_PATHS } from "./app-paths";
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
 * Optional UX flag after DB completion succeeds.
 * Never used alone to skip onboarding or mark completion.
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

/** Branch kind for post-auth / onboarding. */
export type MemberOnboardingKind =
  | "no_profile"
  | "interest_incomplete"
  | "complete";

/**
 * Phase 8.6.4 — same Auth UUID soft sync must keep the painted profile.
 * Clearing profileReady on every refresh/TOKEN_REFRESHED remounts InterestStep
 * and blinks the onboarding screen for new members.
 */
export function shouldRetainProfileDuringSoftSync(
  prevUserId: string | null | undefined,
  nextUserId: string | null | undefined,
): boolean {
  return Boolean(nextUserId) && prevUserId === nextUserId;
}

/**
 * Classify member state from Auth UUID profile load.
 * - no_profile: missing DB nick and/or avatar
 * - interest_incomplete: DB nick+avatar, onboarding_completed_at still null
 * - complete: onboarding_completed_at set (Phase 5.3 RPC)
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
 * Wizard step. LocalStorage drafts alone must NOT skip nick/avatar.
 * Nick+avatar in DB → interests (never force nickname restart).
 */
export function resolveOnboardingStep(
  profile: MemberProfileStub | null,
  _userId: string,
): OnboardingStep {
  const kind = classifyMemberOnboarding(profile);
  if (kind === "complete" || kind === "interest_incomplete") {
    return "interests";
  }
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
 * Post-login path (wait for Auth + profiles first).
 * - complete → `/home`
 * - interest_incomplete → /onboarding (interests)
 * - no_profile → /onboarding
 * Soft-complete localStorage must NOT skip DB completion.
 * Callers with a safe deep-link (e.g. `/map?event=`) should prefer that
 * after `safeAppPath` instead of this default.
 */
export function resolvePostAuthPath(
  profile: MemberProfileStub | null,
  _userId: string,
): string {
  const kind = classifyMemberOnboarding(profile);
  if (kind === "complete") return APP_PATHS.home;
  return APP_PATHS.onboarding;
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
