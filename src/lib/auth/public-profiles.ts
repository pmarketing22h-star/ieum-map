/**
 * Public member display via profiles_public (anon/authenticated SELECT).
 * Used to refresh creator / participant labels by Auth UUID.
 */

import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import { hasSupabaseEnv } from "@/lib/supabase/client";

export interface PublicProfileView {
  userId: string;
  nickname: string;
  avatarId: string | null;
}

const cache = new Map<string, PublicProfileView>();

export function peekCachedPublicNickname(userId: string): string | null {
  return cache.get(userId)?.nickname ?? null;
}

export async function fetchPublicProfilesByIds(
  userIds: string[],
): Promise<Map<string, PublicProfileView>> {
  const out = new Map<string, PublicProfileView>();
  const unique = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))];
  if (!unique.length || !hasSupabaseEnv()) return out;

  const missing: string[] = [];
  for (const id of unique) {
    const hit = cache.get(id);
    if (hit) out.set(id, hit);
    else missing.push(id);
  }
  if (!missing.length) return out;

  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("profiles_public")
      .select("user_id, nickname, avatar_id")
      .in("user_id", missing);
    if (error || !data) return out;
    for (const row of data) {
      const userId = row.user_id as string;
      const nickname = String(row.nickname ?? "").trim();
      if (!userId || !nickname) continue;
      const view: PublicProfileView = {
        userId,
        nickname: nickname.slice(0, 16),
        avatarId: (row.avatar_id as string | null) ?? null,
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
