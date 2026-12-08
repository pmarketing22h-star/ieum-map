/**
 * Phase 5.5.4 B2.2 A — server-only chat persist (service_role).
 * No anon INSERT fallback. Schema-compatible before/after SQL 010.
 */

import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
} from "@/lib/avatar/random";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "@/lib/supabase/client";
import {
  getSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import type { ChatMessage } from "@/lib/realtime/types";
import type { ServerChatProfile } from "./mint-message";
import {
  getSenderUserIdColumnState,
  isMissingSenderUserIdColumnError,
  setSenderUserIdColumnState,
} from "./messages-schema";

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

function baseRow(roomId: string, message: ChatMessage) {
  return {
    id: message.id,
    room_id: roomId,
    session_id: message.sessionId,
    nickname: message.nickname,
    body: message.body,
  };
}

/**
 * Attested sender only from server-minted message.userId (JWT path).
 * Guest → null. Never accept a separate client-supplied sender_user_id.
 */
function attestedSenderUserId(message: ChatMessage): string | null {
  const uid = message.userId?.trim() || null;
  if (!uid) return null;
  if (message.trustSource !== "server" || message.serverVerified !== true) {
    return null;
  }
  return uid;
}

async function insertWithAdmin(
  roomId: string,
  message: ChatMessage,
  includeSenderCol: boolean,
): Promise<ChatMessage> {
  const admin = getSupabaseAdminClient();
  const row = includeSenderCol
    ? {
        ...baseRow(roomId, message),
        sender_user_id: attestedSenderUserId(message),
      }
    : baseRow(roomId, message);

  const query = admin.from("messages").insert(row);
  const { data, error } = includeSenderCol
    ? await query
        .select("id, session_id, nickname, body, created_at, sender_user_id")
        .single()
    : await query
        .select("id, session_id, nickname, body, created_at")
        .single();

  if (error) throw error;

  if (includeSenderCol) {
    setSenderUserIdColumnState("present");
  }

  const createdRaw =
    data && typeof data === "object" && "created_at" in data
      ? (data as { created_at?: string }).created_at
      : undefined;
  const createdAt = createdRaw
    ? new Date(createdRaw).getTime()
    : message.createdAt;

  return { ...message, createdAt };
}

/**
 * Durable persist — service_role ONLY. Fail closed if admin unavailable.
 * Pre-010: legacy insert without sender_user_id after confirmed missing-column.
 * Post-010: must write sender_user_id; UUID write failures are never hidden.
 */
export async function persistServerChatMessage(
  roomId: string,
  message: ChatMessage,
): Promise<ChatMessage> {
  if (!hasSupabaseEnv()) {
    return message;
  }

  if (!hasSupabaseAdminEnv()) {
    throw new Error(
      "Chat persist requires SUPABASE_SERVICE_ROLE_KEY (anon INSERT disabled).",
    );
  }

  const state = getSenderUserIdColumnState();

  // Known absent (pre-010 Preview) — legacy columns only.
  if (state === "absent") {
    return insertWithAdmin(roomId, message, false);
  }

  // present or unknown — try with sender_user_id first.
  try {
    return await insertWithAdmin(roomId, message, true);
  } catch (error) {
    if (isMissingSenderUserIdColumnError(error)) {
      setSenderUserIdColumnState("absent");
      // Confirmed missing — one legacy retry. Never treat other errors this way.
      return insertWithAdmin(roomId, message, false);
    }
    // Column believed present / other failure — do not hide UUID write errors.
    throw error;
  }
}

/**
 * After SQL 010 apply: clear cached "absent" so next insert probes again.
 * Call from ops/docs only; also safe to invoke on server boot if desired later.
 */
export function refreshMessagesSchemaCompatibilityCache(): void {
  setSenderUserIdColumnState("unknown");
}
