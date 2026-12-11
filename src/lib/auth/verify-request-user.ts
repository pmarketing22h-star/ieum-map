/**
 * Server-only: verify Supabase Auth JWT from Authorization Bearer.
 * Never trust client-supplied user ids.
 *
 * Phase 5.5.3 C:
 *   • No Bearer → guest
 *   • Bearer present but invalid/expired → invalid (API must 401; never guest)
 *   • Valid JWT → member with auth.uid()
 */

import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "@/lib/supabase/client";

export type RequestAuthResult =
  | { status: "guest" }
  | { status: "invalid"; reason: "malformed" | "verify_failed" }
  | { status: "member"; userId: string };

/**
 * Resolve request Auth for room create and similar write APIs.
 * Distinguishes missing token (guest) from bad token (must not fall through).
 */
export async function resolveRequestAuth(
  request: Request,
): Promise<RequestAuthResult> {
  const header = request.headers.get("authorization")?.trim() || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const token = match?.[1]?.trim();
  if (!token) {
    return { status: "guest" };
  }
  // Bearer present but empty / whitespace-only after capture
  if (!token.length) {
    return { status: "invalid", reason: "malformed" };
  }

  if (!hasSupabaseEnv()) {
    return { status: "invalid", reason: "verify_failed" };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) {
    return { status: "invalid", reason: "verify_failed" };
  }

  try {
    const sb = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data.user?.id) {
      return { status: "invalid", reason: "verify_failed" };
    }
    return { status: "member", userId: data.user.id };
  } catch {
    return { status: "invalid", reason: "verify_failed" };
  }
}

/**
 * @deprecated Prefer resolveRequestAuth — this collapses invalid→null (guest),
 * which is unsafe for create. Kept only for non-create callers that treat
 * null as “no member”; do not use for room create.
 */
export async function verifyRequestUserId(
  request: Request,
): Promise<string | null> {
  const result = await resolveRequestAuth(request);
  return result.status === "member" ? result.userId : null;
}

/** Load nickname for verified Auth UUID (anon-readable profiles_public). */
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
