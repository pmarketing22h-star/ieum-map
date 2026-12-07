/**
 * Soft local draft for member nickname/avatar when SQL 006 is not applied.
 * Never stores Google email / real name. Separate keys from guest identity.
 */

import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
} from "@/lib/avatar/random";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { validateNickname } from "./nickname";

function nickKey(userId: string): string {
  return `ieum-map-member-nick:${userId}`;
}

function avatarKey(userId: string): string {
  return `ieum-map-member-avatar:${userId}`;
}

export function readLocalMemberNickname(userId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(nickKey(userId));
    if (!raw) return null;
    const v = validateNickname(raw);
    return v.ok ? v.value : null;
  } catch {
    return null;
  }
}

export function writeLocalMemberNickname(userId: string, nickname: string): void {
  if (typeof window === "undefined") return;
  const v = validateNickname(nickname);
  if (!v.ok) return;
  try {
    window.localStorage.setItem(nickKey(userId), v.value);
  } catch {
    /* ignore */
  }
}

export function readLocalMemberAvatar(
  userId: string,
): PixelAvatarConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(avatarKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isPixelAvatarConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLocalMemberAvatar(
  userId: string,
  config: PixelAvatarConfig,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      avatarKey(userId),
      JSON.stringify(normalizePixelAvatar(config)),
    );
  } catch {
    /* ignore */
  }
}

export function hasLocalProfileBasics(userId: string): boolean {
  return Boolean(
    readLocalMemberNickname(userId) && readLocalMemberAvatar(userId),
  );
}
