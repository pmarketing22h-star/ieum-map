/**
 * Phase 5.5.4 B2 — pure server mint / open fanout (no Supabase import).
 */

import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { ChatMessage } from "@/lib/realtime/types";
import { sanitizeChatBody } from "@/lib/realtime/types";

export interface ServerChatProfile {
  nickname: string;
  avatar: PixelAvatarConfig | null;
}

export interface MintChatInput {
  roomId: string;
  sessionId: string;
  /** Guest nick allowlist only — ignored for members. */
  guestNickname?: string | null;
  body: string;
  memberUserId?: string | null;
  memberProfile?: ServerChatProfile | null;
}

function mintId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `msg-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

/**
 * Build a server-attested ChatMessage. Caller must have verified Auth already.
 */
export function mintServerChatMessage(
  input: MintChatInput,
): ChatMessage | null {
  const body = sanitizeChatBody(input.body);
  if (!body) return null;
  const sessionId = input.sessionId.trim();
  if (!sessionId) return null;

  const memberId = input.memberUserId?.trim() || null;
  if (memberId) {
    const nick =
      input.memberProfile?.nickname?.trim().slice(0, 16) || "회원";
    return {
      id: mintId(),
      sessionId,
      nickname: nick,
      body,
      createdAt: Date.now(),
      userId: memberId,
      avatar: input.memberProfile?.avatar ?? null,
      displayTier: "member",
      serverVerified: true,
      trustSource: "server",
    };
  }

  const guestNick =
    (input.guestNickname?.trim() || "게스트").slice(0, 16) || "게스트";
  return {
    id: mintId(),
    sessionId,
    nickname: guestNick,
    body,
    createdAt: Date.now(),
    userId: null,
    avatar: null,
    displayTier: "guest",
    serverVerified: true,
    trustSource: "server",
  };
}

/**
 * Strip attestation fields for SSE hub fanout (server persist path only).
 * Peers must never trust client `serverVerified` / `userId` / avatar claims.
 * Open Realtime broadcast must NOT use this as display content (B2.2 F) —
 * use {@link toChatBroadcastSignal} instead.
 */
export function toOpenChatFanout(message: ChatMessage): ChatMessage {
  return {
    id: message.id,
    sessionId: message.sessionId,
    nickname: message.nickname,
    body: message.body,
    createdAt: message.createdAt,
    userId: null,
    avatar: null,
    displayTier: "guest",
    serverVerified: false,
    trustSource: "open",
  };
}

/**
 * Phase 5.5.4 B2.2 F — Realtime broadcast payload is a fetch signal only.
 * No body / nick / userId / avatar / verified flags (never display content).
 */
export function toChatBroadcastSignal(
  message: ChatMessage,
  roomId: string,
): { id: string; roomId: string } {
  return {
    id: message.id,
    roomId: roomId.trim(),
  };
}
