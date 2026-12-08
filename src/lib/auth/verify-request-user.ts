/**
 * Server-only: verify Supabase Auth JWT from Authorization Bearer.
 * Returns auth.uid() — never trust client-supplied user ids.
 */

import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "@/lib/supabase/client";

export async function verifyRequestUserId(
  request: Request,
): Promise<string | null> {
  if (!hasSupabaseEnv()) return null;
  const header = request.headers.get("authorization")?.trim() || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const token = match?.[1]?.trim();
  if (!token) return null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) return null;

  try {
    const sb = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user?.id) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

/** Load nickname for verified Auth UUID (service or user-scoped). */
export async function fetchProfileNicknameForUser(
  userId: string,
): Promise<string | null> {
  if (!hasSupabaseEnv()) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) return null;
  try {
    const sb = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await sb
      .from("profiles_public")
      .select("nickname")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const nick = String(data.nickname ?? "").trim();
    return nick ? nick.slice(0, 16) : null;
  } catch {
    return null;
  }
}
