/**
 * Phase 5.4.2 — room/chat/presence actor identity.
 * Logged-in completed members: profiles nick + avatar_id (Auth UUID).
 * Guests: localStorage guest identity. Never let guest nick win over member.
 */

import { guestAvatarIdFromConfig } from "@/lib/avatar/palette";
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
  return {
    nickname: actor.nickname,
    avatarId: actor.avatarId,
    sessionId: actor.sessionId,
    userId: actor.userId,
  };
}

/** Build room actor from DB-backed member profile. Does NOT write guest localStorage. */
export function roomIdentityFromMember(
  userId: string,
  profile: MemberProfileStub | null | undefined,
): RoomActorIdentity | null {
  const nickname = profile?.nickname?.trim() ?? "";
  if (!nickname || nickname.includes("@")) return null;
  if (!profile?.avatar && !profile?.avatarId) return null;

  const fromId = profile.avatarId;
  const mapped = profile.avatar
    ? guestAvatarIdFromConfig(profile.avatar)
    : null;
  const avatarId = isAvatarId(fromId)
    ? fromId
    : isAvatarId(mapped)
      ? mapped
      : "mint";

  return {
    kind: "member",
    userId,
    nickname: nickname.slice(0, 16),
    avatarId,
    sessionId: ensureTabSessionId(),
  };
}

/** Guest-only path (JoinGate / explore). */
export function roomIdentityFromGuest(
  identity: GuestIdentity,
): RoomActorIdentity {
  return {
    kind: "guest",
    userId: null,
    nickname: identity.nickname,
    avatarId: identity.avatarId,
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
