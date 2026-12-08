import { isDbMemberChatTrustEnabled } from "@/lib/chat/db-trust";
import {
  getSenderUserIdColumnState,
  isMissingSenderUserIdColumnError,
  setSenderUserIdColumnState,
} from "@/lib/chat/messages-schema";
import { getSupabaseAnonClient } from "@/lib/supabase/client";
import type { ChatMessage } from "./types";
import { MAX_CHAT_HISTORY } from "./types";

interface MessageRow {
  id: string;
  room_id?: string;
  session_id: string;
  nickname: string;
  body: string;
  created_at: string;
  sender_user_id?: string | null;
}

/**
 * Map a DB/history row. Member chrome only when trust gate ON + non-null UUID.
 * NULL = guest OR legacy/unattested OR user-deleted (SET NULL) — not "forever guest".
 */
export function messageRowToChatMessage(row: MessageRow): ChatMessage {
  const sender =
    typeof row.sender_user_id === "string" ? row.sender_user_id.trim() : "";
  const gateOn = isDbMemberChatTrustEnabled();
  const attested = gateOn && Boolean(sender);

  return {
    id: row.id,
    sessionId: row.session_id,
    nickname: row.nickname,
    body: row.body,
    createdAt: new Date(row.created_at).getTime(),
    userId: attested ? sender : null,
    avatar: null,
    displayTier: attested ? "member" : "guest",
    serverVerified: false,
    trustSource: "db",
  };
}

const SELECT_WITH_SENDER =
  "id, room_id, session_id, nickname, body, created_at, sender_user_id";
const SELECT_LEGACY = "id, room_id, session_id, nickname, body, created_at";

export async function fetchRecentMessages(
  roomId: string,
  limit = MAX_CHAT_HISTORY,
): Promise<ChatMessage[]> {
  const sb = getSupabaseAnonClient();
  const state = getSenderUserIdColumnState();
  const trySender = state !== "absent";

  if (trySender) {
    const { data, error } = await sb
      .from("messages")
      .select(SELECT_WITH_SENDER)
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (!error) {
      setSenderUserIdColumnState("present");
      return ((data ?? []) as MessageRow[]).map(messageRowToChatMessage).reverse();
    }
    if (isMissingSenderUserIdColumnError(error)) {
      setSenderUserIdColumnState("absent");
    } else {
      throw error;
    }
  }

  const { data, error } = await sb
    .from("messages")
    .select(SELECT_LEGACY)
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as MessageRow[]).map(messageRowToChatMessage).reverse();
}
