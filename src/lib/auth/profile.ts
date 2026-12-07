/**
 * Optional profiles table hook (Phase 5.1.1).
 * Only writes when SQL draft has been applied by the user (do not auto-run 006).
 * Auth identity remains auth.uid() — nickname is display metadata only.
 * Never store or surface Google email on public profile fields.
 * Does NOT transfer guest room ownership / hostToken.
 */

import type { User } from "@supabase/supabase-js";
import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";

export interface MemberProfileStub {
  userId: string;
  nickname: string | null;
  avatarId: string | null;
  onboardingCompleted: boolean;
}

function cleanNickname(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Strip email-like strings — never use Google email as public nickname.
  if (raw.includes("@")) return null;
  const n = raw.trim().slice(0, 16);
  return n.length > 0 ? n : null;
}

/** Prefer Google given name / full name; never email. */
export function displayNameFromUser(user: User): string {
  const meta = user.user_metadata ?? {};
  const fromMeta =
    cleanNickname(typeof meta.nickname === "string" ? meta.nickname : null) ??
    cleanNickname(typeof meta.full_name === "string" ? meta.full_name : null) ??
    cleanNickname(typeof meta.name === "string" ? meta.name : null) ??
    cleanNickname(
      typeof meta.preferred_username === "string"
        ? meta.preferred_username
        : null,
    );
  return fromMeta ?? `이음${user.id.replace(/-/g, "").slice(0, 4)}`;
}

/** Public chrome label — never Google email. */
export function publicMemberLabel(
  profile: MemberProfileStub | null,
  userId: string,
  user?: User | null,
): string {
  const nick = profile?.nickname?.trim();
  if (nick && !nick.includes("@")) return nick;
  if (user) {
    const fromMeta = displayNameFromUser(user);
    if (!fromMeta.includes("@")) return fromMeta;
  }
  return `회원 ${userId.slice(0, 6)}`;
}

/** Read profile if table exists; null if missing / RLS / not applied. */
export async function fetchMemberProfile(
  userId: string,
): Promise<MemberProfileStub | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("profiles")
      .select("user_id, nickname, avatar_id, onboarding_completed_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return null;
    if (!data) return null;
    return {
      userId: data.user_id as string,
      nickname: (data.nickname as string) ?? null,
      avatarId: (data.avatar_id as string) ?? null,
      onboardingCompleted: Boolean(data.onboarding_completed_at),
    };
  } catch {
    return null;
  }
}

/**
 * Ensure a profile row after Google login when table exists.
 * Nickname uniqueness is enforced by DB unique index (SQL draft — not executed here).
 * Silently no-ops if table not applied yet.
 */
export async function ensureMemberProfileStub(user: User): Promise<{
  ok: boolean;
  reason?: "missing_table" | "nickname_taken" | "error" | "ok";
  profile?: MemberProfileStub | null;
}> {
  const nickname = displayNameFromUser(user);

  try {
    const sb = getSupabaseAuthClient();
    const existing = await fetchMemberProfile(user.id);
    if (existing) {
      return { ok: true, reason: "ok", profile: existing };
    }

    const { error } = await sb.from("profiles").insert({
      user_id: user.id,
      nickname,
      avatar_id: "mint",
    });

    if (error) {
      const msg = (error.message || "").toLowerCase();
      if (
        msg.includes("relation") &&
        (msg.includes("does not exist") || msg.includes("schema cache"))
      ) {
        return { ok: false, reason: "missing_table" };
      }
      if (
        msg.includes("duplicate") ||
        msg.includes("unique") ||
        error.code === "23505"
      ) {
        // Collision — retry with uid suffix (still no email).
        const fallback = `이음${user.id.replace(/-/g, "").slice(0, 6)}`;
        const { error: retryError } = await sb.from("profiles").insert({
          user_id: user.id,
          nickname: fallback,
          avatar_id: "mint",
        });
        if (retryError) return { ok: false, reason: "nickname_taken" };
        const profile = await fetchMemberProfile(user.id);
        return { ok: true, reason: "ok", profile };
      }
      return { ok: false, reason: "error" };
    }

    const profile = await fetchMemberProfile(user.id);
    return { ok: true, reason: "ok", profile };
  } catch {
    return { ok: false, reason: "missing_table" };
  }
}

/** @deprecated use resolvePostAuthPath from onboarding.ts */
export function getOnboardingPath(
  profile: MemberProfileStub | null,
): string | null {
  if (!profile) return "/onboarding";
  if (!profile.onboardingCompleted) return "/onboarding";
  return null;
}
