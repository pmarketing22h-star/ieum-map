import { getSupabaseAnonClient } from "@/lib/supabase/client";
import type { ChatMessage } from "./types";
import { MAX_CHAT_HISTORY, sanitizeChatBody } from "./types";

interface MessageRow {
  id: string;
  room_id: string;
  session_id: string;
  nickname: string;
  body: string;
  created_at: string;
}

function rowToMessage(row: MessageRow): ChatMessage {
  // History from PostgREST has no sender_user_id until optional 010.
  return {
    id: row.id,
    sessionId: row.session_id,
    nickname: row.nickname,
    body: row.body,
    createdAt: new Date(row.created_at).getTime(),
    userId: null,
    avatar: null,
    displayTier: "guest",
    serverVerified: false,
    trustSource: "db",
  };
}

export async function fetchRecentMessages(
  roomId: string,
  limit = MAX_CHAT_HISTORY,
): Promise<ChatMessage[]> {
  const { data, error } = await getSupabaseAnonClient()
    .from("messages")
    .select("*")
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as MessageRow[]).map(rowToMessage).reverse();
}

/**
 * @deprecated Phase 5.5.4 B2 — use POST /api/rooms/:id/chat (postRoomChat).
 * Kept for smoke/legacy; client channels no longer call this.
 */
export async function insertChatMessage(input: {
  roomId: string;
  sessionId: string;
  nickname: string;
  body: string;
}): Promise<ChatMessage | null> {
  const body = sanitizeChatBody(input.body);
  if (!body) return null;
  const { data, error } = await getSupabaseAnonClient()
    .from("messages")
    .insert({
      room_id: input.roomId,
      session_id: input.sessionId,
      nickname: input.nickname,
      body,
    })
    .select("*")
    .single();
  if (error) throw error;
  return rowToMessage(data as MessageRow);
}
