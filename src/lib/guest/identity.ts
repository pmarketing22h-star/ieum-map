import type { PixelAvatarConfig } from "@/lib/avatar/types";

export const AVATAR_OPTIONS = [
  { id: "mint", label: "민트", color: 0x1fbf9a },
  { id: "wave", label: "웨이브", color: 0x1494c2 },
  { id: "foam", label: "폼", color: 0x7ed7f0 },
  { id: "coral", label: "코랄", color: 0xff5a45 },
  { id: "ink", label: "잉크", color: 0x102532 },
  { id: "sun", label: "선", color: 0xffc857 },
] as const;

export type AvatarId = (typeof AVATAR_OPTIONS)[number]["id"];

export interface GuestIdentity {
  nickname: string;
  avatarId: AvatarId;
  sessionId: string;
  /** Auth UUID when acting as a logged-in member (Phase 5.4.2). Guests omit/null. */
  userId?: string | null;
  /**
   * Full MY ROOM pixel avatar (6 keys). When present for members, room/chat
   * must prefer this over palette avatarId / guest defaults.
   */
  avatar?: PixelAvatarConfig | null;
}

const NICK_KEY = "ieum-map-nickname";
const AVATAR_KEY = "ieum-map-avatar";
const SESSION_KEY = "ieum-map-session";

function isAvatarId(value: string | null): value is AvatarId {
  return AVATAR_OPTIONS.some((option) => option.id === value);
}

function newSessionId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `sess-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function ensureTabSessionId(): string {
  // Per-tab id so two windows/tabs can sync as distinct peers.
  let sessionId = window.sessionStorage.getItem(SESSION_KEY)?.trim();
  if (!sessionId) {
    sessionId = newSessionId();
    window.sessionStorage.setItem(SESSION_KEY, sessionId);
  }
  return sessionId;
}

/**
 * Phase 5.5.1 — rotate tab sessionId on logout so member→guest continuity
 * does not keep the same presence capability key.
 */
export function rotateTabSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  const sessionId = newSessionId();
  try {
    window.sessionStorage.setItem(SESSION_KEY, sessionId);
  } catch {
    // private mode
  }
  return sessionId;
}

export function readGuestIdentity(): GuestIdentity | null {
  if (typeof window === "undefined") return null;
  const nickname = window.localStorage.getItem(NICK_KEY)?.trim() ?? "";
  const avatarRaw = window.localStorage.getItem(AVATAR_KEY);
  if (!nickname || !isAvatarId(avatarRaw)) return null;
  // Guests never carry Auth UUID — strip any leftover member userId.
  return {
    nickname,
    avatarId: avatarRaw,
    sessionId: ensureTabSessionId(),
    userId: null,
    avatar: null,
  };
}

export function saveGuestIdentity(
  nickname: string,
  avatarId: AvatarId,
): GuestIdentity {
  const clean = nickname.trim().slice(0, 16) || "게스트";
  window.localStorage.setItem(NICK_KEY, clean);
  window.localStorage.setItem(AVATAR_KEY, avatarId);
  return {
    nickname: clean,
    avatarId,
    sessionId: ensureTabSessionId(),
    userId: null,
    avatar: null,
  };
}

export function peekNickname(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(NICK_KEY)?.trim() ?? "";
}

/** Used by map create-room when a full identity may not exist yet. */
export function getOrCreateNickname(): string {
  if (typeof window === "undefined") return "게스트";
  const existing = peekNickname();
  if (existing) return existing;
  const generated = `게스트${Math.floor(100 + Math.random() * 900)}`;
  window.localStorage.setItem(NICK_KEY, generated);
  return generated;
}

export function avatarColor(id: AvatarId): number {
  return AVATAR_OPTIONS.find((option) => option.id === id)?.color ?? 0x1fbf9a;
}
