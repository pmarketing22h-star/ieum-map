/**
 * Member profiles (Phase 5.2).
 * Persists to Supabase `profiles` when SQL 006 is applied.
 * Auth identity = auth.uid(). Never store/surface Google email / real name.
 * Guest nicknames stay in a separate localStorage namespace.
 *
 * Column grants (006): INSERT/UPDATE only user-editable cols
 * (user_id on insert, nickname, avatar_id, avatar_json, bio).
 * Do NOT upsert — PostgREST ON CONFLICT DO UPDATE would touch user_id and
 * fail column grants; use insert-or-update instead.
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
  /** Nickname + avatar on server (or merged draft). */
  profileBasicsDone: boolean;
  /** True when nickname+avatar were read from DB (not local-only). */
  persistedToDb?: boolean;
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
    persistedToDb: Boolean(nickname && avatar),
  };
}

/** True missing-relation / schema-cache only — never match CHECK or column names. */
function isMissingTableError(error: {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}): boolean {
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = `${error.message || ""} ${error.details || ""} ${error.hint || ""}`.toLowerCase();
  return (
    (msg.includes("does not exist") &&
      (msg.includes("relation") || msg.includes("schema cache") || msg.includes("could not find"))) ||
    (msg.includes("schema cache") && msg.includes("profiles"))
  );
}

function supabaseProjectHost(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  try {
    return raw ? new URL(raw).host : "env-missing";
  } catch {
    return "invalid-url";
  }
}

function formatDbError(error: {
  message?: string;
  code?: string;
}): string {
  const host = supabaseProjectHost();
  const code = error.code ? ` [${error.code}]` : "";
  const msg = (error.message || "unknown").slice(0, 180);
  return `DB 저장 실패 (${host})${code}: ${msg}`;
}

const OWN_SELECT =
  "user_id, nickname, avatar_id, avatar_json, bio, onboarding_completed_at";

/** Server row only — no localStorage merge (for existence + post-save verify). */
export async function fetchRemoteMemberProfile(
  userId: string,
): Promise<MemberProfileStub | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("profiles")
      .select(OWN_SELECT)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      if (isMissingTableError(error)) return null;
      return null;
    }
    if (!data) return null;
    return mapRow(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** Read profile; prefer server, fill gaps from local drafts. */
export async function fetchMemberProfile(
  userId: string,
): Promise<MemberProfileStub | null> {
  try {
    const remote = await fetchRemoteMemberProfile(userId);
    return mergeLocalOnly(userId, remote);
  } catch {
    return mergeLocalOnly(userId, null);
  }
}

/**
 * Merge local drafts under server row.
 * Prefer server fields when present. Never invent onboarding_completed_at.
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
    persistedToDb: Boolean(remote?.persistedToDb),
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
    const { data, error } = await sb
      .from("profiles_public")
      .select("user_id, nickname")
      .ilike("nickname", v.value)
      .maybeSingle();
    if (error) {
      if (
        isMissingTableError(error) ||
        (error.message || "").toLowerCase().includes("profiles_public")
      ) {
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

type EditablePayload = {
  nickname: string;
  avatar_id: string;
  avatar_json: PixelAvatarConfig;
  bio?: string | null;
};

/**
 * INSERT (no row) or UPDATE (row exists). Never upsert — avoids ON CONFLICT
 * requiring UPDATE privilege on user_id under column grants.
 * Does not write onboarding_completed_at (stays NULL until 5.3).
 */
async function persistEditableProfile(
  userId: string,
  fields: EditablePayload,
): Promise<{ ok: true; profile: MemberProfileStub } | { ok: false; reason: string }> {
  const sb = getSupabaseAuthClient();
  const remote = await fetchRemoteMemberProfile(userId);

  if (!remote) {
    const { error } = await sb.from("profiles").insert({
      user_id: userId,
      nickname: fields.nickname,
      avatar_id: fields.avatar_id,
      avatar_json: fields.avatar_json,
      ...(fields.bio !== undefined ? { bio: fields.bio } : {}),
    });
    if (error) {
      if (error.code === "23505") {
        return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
      }
      if (isMissingTableError(error)) {
        return {
          ok: false,
          reason: `profiles 테이블이 없어요 (${supabaseProjectHost()}). SQL 006이 이 프로젝트에 적용됐는지 확인해 주세요.`,
        };
      }
      return { ok: false, reason: formatDbError(error) };
    }
  } else {
    const { error } = await sb
      .from("profiles")
      .update({
        nickname: fields.nickname,
        avatar_id: fields.avatar_id,
        avatar_json: fields.avatar_json,
        ...(fields.bio !== undefined ? { bio: fields.bio } : {}),
      })
      .eq("user_id", userId);
    if (error) {
      if (error.code === "23505") {
        return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
      }
      return { ok: false, reason: formatDbError(error) };
    }
  }

  const verified = await fetchRemoteMemberProfile(userId);
  if (!verified?.nickname) {
    return {
      ok: false,
      reason: `DB에 저장되지 않았어요 (${supabaseProjectHost()}). Auth 세션·프로젝트 URL을 확인해 주세요.`,
    };
  }

  return { ok: true, profile: verified };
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

  const remote = await fetchRemoteMemberProfile(user.id);
  const avatar =
    remote?.avatar ??
    readLocalMemberAvatar(user.id) ??
    DEFAULT_PIXEL_AVATAR;
  const avatarId = guestAvatarIdFromConfig(avatar);

  const persisted = await persistEditableProfile(user.id, {
    nickname: v.value,
    avatar_id: avatarId,
    avatar_json: avatar,
    bio: remote?.bio ?? null,
  });

  if (!persisted.ok) {
    // Keep local draft for retry — do not treat as success.
    writeLocalMemberNickname(user.id, v.value);
    return { ok: false, reason: persisted.reason };
  }

  writeLocalMemberNickname(user.id, v.value);
  writeLocalMemberAvatar(user.id, avatar);
  return {
    ok: true,
    profile: mergeLocalOnly(user.id, persisted.profile),
  };
}

export async function saveMemberAvatar(
  user: User,
  config: PixelAvatarConfig,
): Promise<{ ok: boolean; reason?: string; profile?: MemberProfileStub | null }> {
  const avatar = normalizePixelAvatar(config);
  const avatarId = guestAvatarIdFromConfig(avatar);

  const remote = await fetchRemoteMemberProfile(user.id);
  const nickRaw =
    remote?.nickname ??
    readLocalMemberNickname(user.id) ??
    "";
  const nickParsed = validateNickname(nickRaw);
  if (!nickParsed.ok) {
    writeLocalMemberAvatar(user.id, avatar);
    return {
      ok: false,
      reason: "닉네임을 먼저 저장해 주세요.",
    };
  }

  const persisted = await persistEditableProfile(user.id, {
    nickname: nickParsed.value,
    avatar_id: avatarId,
    avatar_json: avatar,
    bio: remote?.bio ?? null,
  });

  if (!persisted.ok) {
    writeLocalMemberAvatar(user.id, avatar);
    return { ok: false, reason: persisted.reason };
  }

  writeLocalMemberNickname(user.id, nickParsed.value);
  writeLocalMemberAvatar(user.id, avatar);
  return {
    ok: true,
    profile: mergeLocalOnly(user.id, persisted.profile),
  };
}

/** @deprecated use resolvePostAuthPath from onboarding.ts */
export function getOnboardingPath(
  profile: MemberProfileStub | null,
): string | null {
  if (!profile) return "/onboarding";
  if (!profile.onboardingCompleted) return "/onboarding";
  return null;
}
