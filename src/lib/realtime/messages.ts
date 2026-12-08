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
 * Map a DB/history / postgres_changes row.
 * Member chrome only when trust gate ON + non-null sender_user_id (no nick-only).
 * NULL sender = guest / legacy / user-deleted — unattested, never forged member.
 * Returns null when room_id is present and does not match expectedRoomId.
 */
export function messageRowToChatMessage(
  row: MessageRow,
  expectedRoomId?: string,
): ChatMessage | null {
  const expected = expectedRoomId?.trim();
  const rowRoom =
    typeof row.room_id === "string" ? row.room_id.trim() : "";
  if (expected && rowRoom && rowRoom !== expected) {
    return null;
  }

  const id = typeof row.id === "string" ? row.id.trim() : "";
  if (!id) return null;

  const sender =
    typeof row.sender_user_id === "string" ? row.sender_user_id.trim() : "";
  const gateOn = isDbMemberChatTrustEnabled();
  // Gate ON + non-null UUID only — never nickname→member, never client claims.
  const attested = gateOn && Boolean(sender);

  return {
    id,
    sessionId: row.session_id,
    nickname: (row.nickname?.trim() || "게스트").slice(0, 16),
    body: row.body,
    createdAt: new Date(row.created_at).getTime(),
    userId: attested ? sender : null,
    avatar: null, // profiles_public enrich is fail-safe at UI layer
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
      return ((data ?? []) as MessageRow[])
        .map((row) => messageRowToChatMessage(row, roomId))
        .filter((m): m is ChatMessage => m != null)
        .reverse();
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
  return ((data ?? []) as MessageRow[])
    .map((row) => messageRowToChatMessage(row, roomId))
    .filter((m): m is ChatMessage => m != null)
    .reverse();
}
