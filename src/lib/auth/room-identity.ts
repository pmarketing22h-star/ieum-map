/**
 * Phase 5.4.2 / 5.4.3 — room/chat/presence actor identity.
 * Logged-in completed members: profiles nick + avatar_json (Auth UUID).
 * Guests: localStorage guest identity. Never let guest nick/avatar win over member.
 */

import { guestAvatarIdFromConfig } from "@/lib/avatar/palette";
import { isPixelAvatarConfig, normalizePixelAvatar } from "@/lib/avatar/random";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import {
  AVATAR_OPTIONS,
  getOrCreateNickname,
  peekNickname,
  readGuestIdentity,
  type AvatarId,
  type GuestIdentity,
} from "@/lib/guest/identity";
import type { MemberProfileStub } from "@/lib/auth/profile";

function isAvatarId(value: string | null | undefined): value is AvatarId {
  return AVATAR_OPTIONS.some((option) => option.id === value);
}

function ensureTabSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  const KEY = "ieum-map-session";
  const store = window.sessionStorage;
  if (!store || typeof store.getItem !== "function") {
    return `sess-${Date.now()}`;
  }
  let sessionId = store.getItem(KEY)?.trim();
  if (!sessionId) {
    sessionId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    store.setItem(KEY, sessionId);
  }
  return sessionId;
}

export type RoomActorIdentity = GuestIdentity & {
  /** Auth UUID when member; null for guests. */
  userId: string | null;
  kind: "member" | "guest";
};

export function toGuestIdentity(actor: RoomActorIdentity): GuestIdentity {
  // Guests must never publish a member UUID (spoof / leftover).
  const userId = actor.kind === "member" ? actor.userId : null;
  return {
    nickname: actor.nickname,
    avatarId: actor.avatarId,
    sessionId: actor.sessionId,
    userId,
    avatar: actor.kind === "member" ? (actor.avatar ?? null) : null,
  };
}

/** Build room actor from DB-backed member profile. Does NOT write guest localStorage. */
export function roomIdentityFromMember(
  userId: string,
  profile: MemberProfileStub | null | undefined,
): RoomActorIdentity | null {
  const nickname = profile?.nickname?.trim() ?? "";
  if (!nickname || nickname.includes("@")) return null;

  const avatarJson =
    profile?.avatar && isPixelAvatarConfig(profile.avatar)
      ? normalizePixelAvatar(profile.avatar)
      : null;

  // Valid avatar_json wins — never fall back to guest palette as the look.
  if (!avatarJson && !profile?.avatarId) return null;

  const mapped = avatarJson ? guestAvatarIdFromConfig(avatarJson) : null;
  const fromId = profile?.avatarId;
  const avatarId = avatarJson
    ? isAvatarId(mapped)
      ? mapped
      : "mint"
    : isAvatarId(fromId)
      ? fromId
      : "mint";

  return {
    kind: "member",
    userId,
    nickname: nickname.slice(0, 16),
    avatarId,
    avatar: avatarJson,
    sessionId: ensureTabSessionId(),
  };
}

/** Guest-only path (JoinGate / explore). Always strips member userId/avatar. */
export function roomIdentityFromGuest(
  identity: GuestIdentity,
): RoomActorIdentity {
  return {
    kind: "guest",
    userId: null,
    nickname: identity.nickname.trim().slice(0, 16) || "게스트",
    avatarId: identity.avatarId,
    avatar: null,
    sessionId: identity.sessionId || ensureTabSessionId(),
  };
}

export function readGuestRoomIdentity(): RoomActorIdentity | null {
  const existing = readGuestIdentity();
  if (existing) return roomIdentityFromGuest(existing);
  const nick = peekNickname();
  if (!nick) return null;
  return {
    kind: "guest",
    userId: null,
    nickname: nick.slice(0, 16),
    avatarId: "mint",
    avatar: null,
    sessionId: ensureTabSessionId(),
  };
}

/**
 * Nickname for room create stamp.
 * Member profile wins; never invent guest nick while a member session is loading.
 */
export function resolveCreateNickname(input: {
  userId: string | null;
  profileReady: boolean;
  profile: MemberProfileStub | null;
}): { ok: true; nickname: string; kind: "member" | "guest" } | { ok: false; reason: "profile_loading" | "profile_incomplete" } {
  if (input.userId) {
    if (!input.profileReady) return { ok: false, reason: "profile_loading" };
    const nick = input.profile?.nickname?.trim();
    if (!nick || !input.profile?.onboardingCompleted) {
      return { ok: false, reason: "profile_incomplete" };
    }
    return { ok: true, nickname: nick.slice(0, 16), kind: "member" };
  }
  // Guest — may create/use guest localStorage nick.
  return { ok: true, nickname: getOrCreateNickname(), kind: "guest" };
}

/** Prefer full pixel avatar when valid; else null (caller may use guest palette). */
export function memberAvatarOrNull(
  avatar: PixelAvatarConfig | null | undefined,
): PixelAvatarConfig | null {
  if (avatar && isPixelAvatarConfig(avatar)) {
    return normalizePixelAvatar(avatar);
  }
  return null;
}
