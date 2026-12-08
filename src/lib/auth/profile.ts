/**
 * Member profiles (Phase 5.2).
 * Persists to Supabase `profiles` when SQL 006 is applied.
 * Auth identity = auth.uid(). Never store/surface Google email / real name.
 *
 * Column grants (006): INSERT (user_id, nickname, avatar_id, avatar_json, bio);
 * UPDATE (nickname, avatar_id, avatar_json, bio). Never upsert (needs UPDATE on user_id).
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
import { validateBio } from "./bio";
import { validateNickname } from "./nickname";
import {
  readLocalMemberAvatar,
  readLocalMemberNickname,
  writeLocalMemberAvatar,
  writeLocalMemberNickname,
} from "./profile-local";
import { invalidatePublicProfile } from "./public-profiles";

export interface MemberProfileStub {
  userId: string;
  nickname: string | null;
  avatarId: string | null;
  avatar: PixelAvatarConfig | null;
  bio: string | null;
  onboardingCompleted: boolean;
  profileBasicsDone: boolean;
  persistedToDb?: boolean;
}

function cleanLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw.includes("@")) return null;
  const n = raw.trim().slice(0, 16);
  return n.length > 0 ? n : null;
}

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
  const avatar = isPixelAvatarConfig(avatarRaw)
    ? normalizePixelAvatar(avatarRaw)
    : null;
  const nickname = (data.nickname as string) ?? null;
  const avatarId =
    (data.avatar_id as string) ??
    (avatar ? guestAvatarIdFromConfig(avatar) : null);
  return {
    userId: data.user_id as string,
    nickname,
    avatarId,
    avatar,
    bio: (data.bio as string | null) ?? null,
    onboardingCompleted: Boolean(data.onboarding_completed_at),
    profileBasicsDone: Boolean(nickname && avatar),
    // Any profiles row for this Auth UUID counts as DB-backed (returning user),
    // even if avatar_json still needs a repair pass on the avatar step.
    persistedToDb: true,
  };
}

/** Escape `%` / `_` / `\` so PostgREST `ilike` is an exact case-insensitive match. */
export function escapeIlikeExact(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/** True when a profiles(_public) hit belongs to someone else. */
export function nicknameOwnedByOther(
  ownerUserId: string | null | undefined,
  selfUserId: string,
): boolean {
  if (!ownerUserId) return false;
  return ownerUserId !== selfUserId;
}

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
      (msg.includes("relation") ||
        msg.includes("schema cache") ||
        msg.includes("could not find"))) ||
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

function supabaseRef(): string | null {
  const host = supabaseProjectHost();
  if (host === "env-missing" || host === "invalid-url") return null;
  return host.split(".")[0] || null;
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
      return null;
    }
    if (!data) return null;
    return mapRow(data as Record<string, unknown>);
  } catch (e) {
    return null;
  }
}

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

  const pattern = escapeIlikeExact(v.value);

  try {
    const sb = getSupabaseAuthClient();
    // Exclude own Auth UUID — keeping/re-saving your nick must never count as taken.
    const { data, error } = await sb
      .from("profiles_public")
      .select("user_id, nickname")
      .ilike("nickname", pattern)
      .neq("user_id", userId)
      .maybeSingle();
    if (error) {
      if (
        isMissingTableError(error) ||
        (error.message || "").toLowerCase().includes("profiles_public")
      ) {
        const legacy = await sb
          .from("profiles")
          .select("user_id")
          .ilike("nickname", pattern)
          .neq("user_id", userId)
          .maybeSingle();
        if (legacy.error) return { available: true, reason: "offline" };
        if (!legacy.data) return { available: true };
        if (nicknameOwnedByOther(legacy.data.user_id as string, userId)) {
          return { available: false, reason: "taken" };
        }
        return { available: true };
      }
      return { available: true, reason: "offline" };
    }
    if (!data) return { available: true };
    if (nicknameOwnedByOther(data.user_id as string, userId)) {
      return { available: false, reason: "taken" };
    }
    return { available: true };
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

async function updateOwnProfileRow(
  userId: string,
  fields: EditablePayload,
): Promise<{ ok: true; profile: MemberProfileStub } | { ok: false; reason: string }> {
  const sb = getSupabaseAuthClient();
  const { data, error } = await sb
    .from("profiles")
    .update({
      nickname: fields.nickname,
      avatar_id: fields.avatar_id,
      avatar_json: fields.avatar_json,
      ...(fields.bio !== undefined ? { bio: fields.bio } : {}),
    })
    .eq("user_id", userId)
    .select(OWN_SELECT)
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      // Unique on nickname — another member already holds this nick.
      return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
    }
    return { ok: false, reason: formatDbError(error) };
  }

  if (!data) {
    return {
      ok: false,
      reason: `UPDATE 후 행이 안 보여요 (${supabaseProjectHost()}).`,
    };
  }

  return { ok: true, profile: mapRow(data as Record<string, unknown>) };
}

/**
 * INSERT (no row) or UPDATE (row exists) with RETURNING select for evidence.
 * Never upsert. Never writes onboarding_completed_at.
 *
 * 23505 on INSERT is often own PK (SELECT miss / race), not "nick taken" —
 * recover by UPDATE on auth.uid() after confirming no other owner.
 */
async function persistEditableProfile(
  userId: string,
  fields: EditablePayload,
): Promise<{ ok: true; profile: MemberProfileStub } | { ok: false; reason: string }> {
  const sb = getSupabaseAuthClient();
  const remote = await fetchRemoteMemberProfile(userId);

  if (remote) {
    return updateOwnProfileRow(userId, fields);
  }

  const insertBody = {
    user_id: userId,
    nickname: fields.nickname,
    avatar_id: fields.avatar_id,
    avatar_json: fields.avatar_json,
    ...(fields.bio !== undefined ? { bio: fields.bio } : {}),
  };
  const { data, error } = await sb
    .from("profiles")
    .insert(insertBody)
    .select(OWN_SELECT)
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      // Own row may already exist (PK) or nick taken by someone else.
      const existing = await fetchRemoteMemberProfile(userId);
      if (existing) {
        return updateOwnProfileRow(userId, fields);
      }
      const availability = await checkNicknameAvailable(fields.nickname, userId);
      if (!availability.available && availability.reason === "taken") {
        return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
      }
      return { ok: false, reason: formatDbError(error) };
    }
    if (isMissingTableError(error)) {
      return {
        ok: false,
        reason: `profiles 테이블이 없어요 (${supabaseProjectHost()}). SQL 006이 이 프로젝트에 적용됐는지 확인해 주세요.`,
      };
    }
    return { ok: false, reason: formatDbError(error) };
  }

  if (!data) {
    return {
      ok: false,
      reason: `INSERT 후 행이 안 보여요 (${supabaseProjectHost()}). RLS/세션을 확인해 주세요.`,
    };
  }

  return { ok: true, profile: mapRow(data as Record<string, unknown>) };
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
    writeLocalMemberNickname(user.id, v.value);
    return { ok: false, reason: persisted.reason };
  }

  writeLocalMemberNickname(user.id, v.value);
  writeLocalMemberAvatar(user.id, avatar);
  invalidatePublicProfile(user.id);

  // Hard gate: must be DB-backed
  if (!persisted.profile.persistedToDb) {
    return { ok: false, reason: "DB 저장 확인 실패." };
  }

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
    return { ok: false, reason: "닉네임을 먼저 저장해 주세요." };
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
  invalidatePublicProfile(user.id);

  if (!persisted.profile.persistedToDb) {
    return { ok: false, reason: "DB 저장 확인 실패." };
  }

  return {
    ok: true,
    profile: mergeLocalOnly(user.id, persisted.profile),
  };
}

/**
 * Phase 5.4 — edit nick + avatar + bio in one DB write.
 * Success only when RETURNING row confirms persistence. Own nick excluded from uniqueness.
 */
export async function saveMemberProfileEdit(
  user: User,
  fields: {
    nickname: string;
    avatar: PixelAvatarConfig;
    bio?: string | null;
  },
): Promise<{ ok: boolean; reason?: string; profile?: MemberProfileStub | null }> {
  const nick = validateNickname(fields.nickname);
  if (!nick.ok) return { ok: false, reason: nick.message };

  const bio = validateBio(fields.bio);
  if (!bio.ok) return { ok: false, reason: bio.message };

  const availability = await checkNicknameAvailable(nick.value, user.id);
  if (!availability.available && availability.reason === "taken") {
    return { ok: false, reason: "이미 사용 중인 닉네임이에요." };
  }

  const avatar = normalizePixelAvatar(fields.avatar);
  const avatarId = guestAvatarIdFromConfig(avatar);

  const persisted = await persistEditableProfile(user.id, {
    nickname: nick.value,
    avatar_id: avatarId,
    avatar_json: avatar,
    bio: bio.value,
  });

  if (!persisted.ok) {
    return { ok: false, reason: persisted.reason };
  }

  writeLocalMemberNickname(user.id, nick.value);
  writeLocalMemberAvatar(user.id, avatar);
  invalidatePublicProfile(user.id);

  if (!persisted.profile.persistedToDb) {
    return { ok: false, reason: "DB 저장 확인 실패." };
  }

  // Re-SELECT evidence — never treat local draft alone as success.
  const confirmed = await fetchRemoteMemberProfile(user.id);
  if (!confirmed?.persistedToDb || confirmed.nickname !== nick.value) {
    return { ok: false, reason: "저장 확인에 실패했어요. 다시 시도해 주세요." };
  }

  return {
    ok: true,
    profile: mergeLocalOnly(user.id, confirmed),
  };
}

export function getOnboardingPath(
  profile: MemberProfileStub | null,
): string | null {
  if (!profile) return "/onboarding";
  if (!profile.onboardingCompleted) return "/onboarding";
  return null;
}
