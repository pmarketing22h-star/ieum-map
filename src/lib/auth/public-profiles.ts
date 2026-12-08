/**
 * Public member display via profiles_public (anon/authenticated SELECT).
 * Used to refresh creator / participant labels + pixel avatars by Auth UUID.
 */

import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
} from "@/lib/avatar/random";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import { hasSupabaseEnv } from "@/lib/supabase/client";

export interface PublicProfileView {
  userId: string;
  nickname: string;
  avatarId: string | null;
  /** Full MY ROOM avatar_json when valid (6 keys). */
  avatar: PixelAvatarConfig | null;
}

const cache = new Map<string, PublicProfileView>();

export function peekCachedPublicNickname(userId: string): string | null {
  return cache.get(userId)?.nickname ?? null;
}

export function peekCachedPublicAvatar(
  userId: string,
): PixelAvatarConfig | null {
  return cache.get(userId)?.avatar ?? null;
}

export function peekCachedPublicProfile(
  userId: string,
): PublicProfileView | null {
  return cache.get(userId) ?? null;
}

/** Drop one user from cache (after MY ROOM save / force refresh). */
export function invalidatePublicProfile(userId: string): void {
  cache.delete(userId);
}

export async function fetchPublicProfilesByIds(
  userIds: string[],
  opts?: { force?: boolean },
): Promise<Map<string, PublicProfileView>> {
  const out = new Map<string, PublicProfileView>();
  const unique = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))];
  if (!unique.length || !hasSupabaseEnv()) return out;

  const missing: string[] = [];
  for (const id of unique) {
    if (opts?.force) cache.delete(id);
    const hit = cache.get(id);
    if (hit) out.set(id, hit);
    else missing.push(id);
  }
  if (!missing.length) return out;

  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("profiles_public")
      .select("user_id, nickname, avatar_id, avatar_json")
      .in("user_id", missing);
    if (error || !data) return out;
    for (const row of data) {
      const userId = row.user_id as string;
      const nickname = String(row.nickname ?? "").trim();
      if (!userId || !nickname) continue;
      const avatarRaw = row.avatar_json;
      const avatar = isPixelAvatarConfig(avatarRaw)
        ? normalizePixelAvatar(avatarRaw)
        : null;
      const view: PublicProfileView = {
        userId,
        nickname: nickname.slice(0, 16),
        avatarId: (row.avatar_id as string | null) ?? null,
        avatar,
      };
      cache.set(userId, view);
      out.set(userId, view);
    }
  } catch {
    // leave partial cache
  }
  return out;
}

/** Drop cache entries (account switch / logout). */
export function clearPublicProfileCache(): void {
  cache.clear();
}
