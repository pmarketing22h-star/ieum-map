/**
 * Phase 5.5.4 B2 — server persist helpers (trusted write path).
 * Pure mint/fanout live in mint-message.ts (smoke-friendly, no Supabase import).
 */

import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
} from "@/lib/avatar/random";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "@/lib/supabase/client";
import { getSupabaseAdminClient, hasSupabaseAdminEnv } from "@/lib/supabase/admin";
import type { ChatMessage } from "@/lib/realtime/types";
import type { ServerChatProfile } from "./mint-message";

export type { ServerChatProfile, MintChatInput } from "./mint-message";
export {
  mintServerChatMessage,
  toOpenChatFanout,
} from "./mint-message";

/** Load nick + avatar_json for an attested Auth UUID (profiles_public). */
export async function fetchServerChatProfile(
  userId: string,
): Promise<ServerChatProfile | null> {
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
      .select("nickname, avatar_json")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const nickname = String(data.nickname ?? "").trim().slice(0, 16);
    if (!nickname) return null;
    const avatarRaw = data.avatar_json;
    const avatar = isPixelAvatarConfig(avatarRaw)
      ? normalizePixelAvatar(avatarRaw)
      : null;
    return { nickname, avatar };
  } catch {
    return null;
  }
}

/**
 * Persist durable row (id/session/nick/body only — no sender_user_id until 010).
 * Prefer service_role so optional 010 can revoke anon INSERT without breaking API.
 */
export async function persistServerChatMessage(
  roomId: string,
  message: ChatMessage,
): Promise<ChatMessage> {
  if (!hasSupabaseEnv()) {
    return message;
  }

  const row = {
    id: message.id,
    room_id: roomId,
    session_id: message.sessionId,
    nickname: message.nickname,
    body: message.body,
  };

  if (hasSupabaseAdminEnv()) {
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("messages")
      .insert(row)
      .select("id, session_id, nickname, body, created_at")
      .single();
    if (error) throw error;
    if (data?.created_at) {
      return {
        ...message,
        createdAt: new Date(data.created_at as string).getTime(),
      };
    }
    return message;
  }

  // Fallback: anon insert (same residual forge path until 010) — still
  // server-chosen nick/id from this process, not client-supplied stamps.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) return message;
  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb
    .from("messages")
    .insert(row)
    .select("id, session_id, nickname, body, created_at")
    .single();
  if (error) throw error;
  if (data?.created_at) {
    return {
      ...message,
      createdAt: new Date(data.created_at as string).getTime(),
    };
  }
  return message;
}
