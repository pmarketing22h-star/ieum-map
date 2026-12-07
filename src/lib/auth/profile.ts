/**
 * Optional profiles table hook (Phase 5.1).
 * Only writes when SQL draft has been applied by the user.
 * Auth identity remains auth.uid() — nickname is display metadata only.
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
  const n = raw.trim().slice(0, 16);
  return n.length > 0 ? n : null;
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
 * Ensure a profile row after signup/login when table exists.
 * Nickname uniqueness is enforced by DB unique index (SQL draft).
 * Silently no-ops if table not applied yet.
 */
export async function ensureMemberProfileStub(user: User): Promise<{
  ok: boolean;
  reason?: "missing_table" | "nickname_taken" | "error" | "ok";
  profile?: MemberProfileStub | null;
}> {
  const nickname =
    cleanNickname(
      typeof user.user_metadata?.nickname === "string"
        ? user.user_metadata.nickname
        : null,
    ) ?? `이음${user.id.replace(/-/g, "").slice(0, 4)}`;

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
        return { ok: false, reason: "nickname_taken" };
      }
      return { ok: false, reason: "error" };
    }

    const profile = await fetchMemberProfile(user.id);
    return { ok: true, reason: "ok", profile };
  } catch {
    return { ok: false, reason: "missing_table" };
  }
}

/** Later onboarding (Phase 5.2+) — exported hook surface only. */
export function getOnboardingPath(profile: MemberProfileStub | null): string | null {
  if (!profile) return "/onboarding"; // future route
  if (!profile.onboardingCompleted) return "/onboarding";
  return null;
}
