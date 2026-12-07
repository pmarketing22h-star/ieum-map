/**
 * Member profiles (Phase 5.2).
 * Writes only when SQL draft has been applied by the user (never auto-run 006).
 * Auth identity = auth.uid(). Nickname/avatar are display metadata only.
 * Never store or surface Google email / real name on public profile fields.
 * Does NOT transfer guest room ownership / hostToken.
 * Guest nicknames (localStorage) are a separate namespace — no DB clash.
 */

import type { User } from "@supabase/supabase-js";
import { guestAvatarIdFromConfig } from "@/lib/avatar/palette";
import {
  normalizePixelAvatar,
  isPixelAvatarConfig,
} from "@/lib/avatar/random";
import {
  DEFAULT_PIXEL_AVATAR,
  type PixelAvatarConfig,
} from "@/lib/avatar/types";
import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import { validateNickname } from "./nickname";
import {
  readLocalMemberAvatar,
  readLocalMemberNickname,
  writeLocalMemberAvatar,
  writeLocalMemberNickname,
} from "./profile-local";

export interface MemberProfileStub {
  userId: string;
  nickname: string | null;
  /** Guest-compat palette id derived from pixel outfit (Presence later). */
  avatarId: string | null;
  avatar: PixelAvatarConfig | null;
  bio: string | null;
  onboardingCompleted: boolean;
  /** Nickname + avatar saved (5.2); interests (5.3) still pending. */
  profileBasicsDone: boolean;
}

/** Soft chrome fallback only — never email. Not used as saved nickname. */
function cleanLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw.includes("@")) return null;
  const n = raw.trim().slice(0, 16);
  return n.length > 0 ? n : null;
}

/**
 * Temporary chrome label before onboarding nickname is chosen.
 * Does NOT write Google real name into profiles — save path uses validateNickname.
 */
export function displayNameFromUser(user: User): string {
  const meta = user.user_metadata ?? {};
  const fromMeta =
    cleanLabel(typeof meta.nickname === "string" ? meta.nickname : null) ??
    cleanLabel(typeof meta.full_name === "string" ? meta.full_name : null) ??
    cleanLabel(typeof meta.name === "string" ? meta.name : null) ??
    cleanLabel(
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
  const local =
    typeof window !== "undefined" ? readLocalMemberNickname(userId) : null;
  if (local) return local;
  if (user) {
    const fromMeta = displayNameFromUser(user);
    if (!fromMeta.includes("@")) return fromMeta;
  }
  return `회원 ${userId.slice(0, 6)}`;
}

function mapRow(data: Record<string, unknown>): MemberProfileStub {
  const avatarRaw = data.avatar_json;
  const avatar = isPixelAvatarConfig(avatarRaw) ? avatarRaw : null;
  const nickname = (data.nickname as string) ?? null;
  const avatarId =
    (data.avatar_id as string) ??
    (avatar ? guestAvatarIdFromConfig(avatar) : null);
  return {
    userId: data.user_id as string,
    nickname,
    avatarId,
    avatar: avatar ? normalizePixelAvatar(avatar) : null,
    bio: (data.bio as string | null) ?? null,
    onboardingCompleted: Boolean(data.onboarding_completed_at),
    profileBasicsDone: Boolean(nickname && avatar),
  };
}

function isMissingTableError(error: {
  message?: string;
  code?: string;
}): boolean {
  const msg = (error.message || "").toLowerCase();
  return (
    (msg.includes("relation") &&
      (msg.includes("does not exist") || msg.includes("schema cache"))) ||
    msg.includes("avatar_json") ||
    error.code === "42P01"
  );
}

/** Read profile if table exists; null if missing / RLS / not applied. */
export async function fetchMemberProfile(
  userId: string,
): Promise<MemberProfileStub | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("profiles")
      .select(
        "user_id, nickname, avatar_id, avatar_json, bio, onboarding_completed_at",
      )
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      // Older draft without avatar_json — soft-fail to local merge.
      if (isMissingTableError(error)) return mergeLocalOnly(userId, null);
      // Retry without avatar_json if column missing.
      const retry = await sb
        .from("profiles")
        .select("user_id, nickname, avatar_id, bio, onboarding_completed_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (retry.error || !retry.data) return mergeLocalOnly(userId, null);
      return mergeLocalOnly(userId, {
        userId: retry.data.user_id as string,
        nickname: (retry.data.nickname as string) ?? null,
        avatarId: (retry.data.avatar_id as string) ?? null,
        avatar: null,
        bio: (retry.data.bio as string | null) ?? null,
        onboardingCompleted: Boolean(retry.data.onboarding_completed_at),
        profileBasicsDone: Boolean(retry.data.nickname && retry.data.avatar_id),
      });
    }
    if (!data) return mergeLocalOnly(userId, null);
    return mergeLocalOnly(userId, mapRow(data as Record<string, unknown>));
  } catch {
    return mergeLocalOnly(userId, null);
  }
}

/**
 * Merge local drafts under server row.
 * Prefer server nickname/avatar/bio/onboardingCompleted when DB has them.
 * Never invent onboarding_completed_at from localStorage (5.3 only).
 */
function mergeLocalOnly(
  userId: string,
  remote: MemberProfileStub | null,
): MemberProfileStub | null {
  const localNick =
    typeof window !== "undefined" ? readLocalMemberNickname(userId) : null;
  const localAvatar =
    typeof window !== "undefined" ? readLocalMemberAvatar(userId) : null;

  if (!remote && !localNick && !localAvatar) return null;

  const nickname = remote?.nickname ?? localNick;
  const avatar = remote?.avatar ?? localAvatar;
  const avatarId =
    remote?.avatarId ??
    (avatar ? guestAvatarIdFromConfig(avatar) : null) ??
    "mint";

  return {
    userId,
    nickname,
    avatarId,
    avatar,
    bio: remote?.bio ?? null,
    onboardingCompleted: remote?.onboardingCompleted ?? false,
    profileBasicsDone: Boolean(nickname && avatar),
  };
}

/**
 * Fetch-only bootstrap after Google login.
 * Does NOT invent a nickname from Google name (5.2 onboarding owns that).
 */
export async function ensureMemberProfileStub(user: User): Promise<{
  ok: boolean;
  reason?: "missing_table" | "error" | "ok";
  profile?: MemberProfileStub | null;
}> {
  try {
    const profile = await fetchMemberProfile(user.id);
    return { ok: true, reason: "ok", profile };
  } catch {
    return { ok: false, reason: "missing_table", profile: null };
  }
}

export async function checkNicknameAvailable(
  nickname: string,
  userId: string,
): Promise<{ available: boolean; reason?: "taken" | "invalid" | "offline" }> {
  const v = validateNickname(nickname);
  if (!v.ok) return { available: false, reason: "invalid" };

  try {
    const sb = getSupabaseAuthClient();
    // Public projection only — base `profiles` is own-row SELECT after hardened RLS.
    const { data, error } = await sb
      .from("profiles_public")
      .select("user_id, nickname")
      .ilike("nickname", v.value)
      .maybeSingle();
    if (error) {
      if (isMissingTableError(error) || (error.message || "").includes("profiles_public")) {
        // Fallback: legacy broad profiles read (pre-harden) or table missing.
        const legacy = await sb
          .from("profiles")
          .select("user_id")
          .ilike("nickname", v.value)
          .maybeSingle();
        if (legacy.error) {
          return { available: true, reason: "offline" };
        }
        if (!legacy.data) return { available: true };
        if ((legacy.data.user_id as string) === userId) return { available: true };
        return { available: false, reason: "taken" };
      }
      return { available: true, reason: "offline" };
    }
    if (!data) return { available: true };
    if ((data.user_id as string) === userId) return { available: true };
    return { available: false, reason: "taken" };
  } catch {
    return { available: true, reason: "offline" };
  }
}

export async function saveMemberNickname(
  user: User,
  nickname: string,
): Promise<{ ok: boolean; reason?: string; profile?: MemberProfileStub | null }> {
  const v = validateNickname(nickname);
  if (!v.ok) return { ok: false, reason: v.message };

  const availability = await checkNicknameAvailable(v.value, user.id);
  if (!availability.available && availability.reason === "taken") {
    return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
  }

  writeLocalMemberNickname(user.id, v.value);

  try {
    const sb = getSupabaseAuthClient();
    const existing = await fetchMemberProfile(user.id);
    const avatar =
      existing?.avatar ??
      readLocalMemberAvatar(user.id) ??
      DEFAULT_PIXEL_AVATAR;
    const avatarId = guestAvatarIdFromConfig(avatar);
    const payload = {
      user_id: user.id,
      nickname: v.value,
      avatar_id: avatarId,
      avatar_json: avatar,
      updated_at: new Date().toISOString(),
    };

    const { error } = await sb.from("profiles").upsert(payload, {
      onConflict: "user_id",
    });
    if (error) {
      if (error.code === "23505") {
        return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
      }
      if (!isMissingTableError(error)) {
        // Column avatar_json missing — try legacy shape.
        const legacy = await sb.from("profiles").upsert(
          {
            user_id: user.id,
            nickname: v.value,
            avatar_id: avatarId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );
        if (legacy.error?.code === "23505") {
          return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
        }
      }
    }
  } catch {
    /* local draft kept */
  }

  const profile = await fetchMemberProfile(user.id);
  return { ok: true, profile };
}

export async function saveMemberAvatar(
  user: User,
  config: PixelAvatarConfig,
): Promise<{ ok: boolean; reason?: string; profile?: MemberProfileStub | null }> {
  const avatar = normalizePixelAvatar(config);
  writeLocalMemberAvatar(user.id, avatar);
  const avatarId = guestAvatarIdFromConfig(avatar);
  const nick =
    readLocalMemberNickname(user.id) ??
    (await fetchMemberProfile(user.id))?.nickname ??
    `이음${user.id.replace(/-/g, "").slice(0, 4)}`;

  try {
    const sb = getSupabaseAuthClient();
    const { error } = await sb.from("profiles").upsert(
      {
        user_id: user.id,
        nickname: nick,
        avatar_id: avatarId,
        avatar_json: avatar,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error && !isMissingTableError(error)) {
      await sb.from("profiles").upsert(
        {
          user_id: user.id,
          nickname: nick,
          avatar_id: avatarId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
    }
  } catch {
    /* local draft kept */
  }

  const profile = await fetchMemberProfile(user.id);
  return { ok: true, profile };
}

/** @deprecated use resolvePostAuthPath from onboarding.ts */
export function getOnboardingPath(
  profile: MemberProfileStub | null,
): string | null {
  if (!profile) return "/onboarding";
  if (!profile.onboardingCompleted) return "/onboarding";
  return null;
}
