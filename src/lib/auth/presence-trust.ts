/**
 * Phase 5.5.4 B1/B2 — presence / chat display trust.
 *
 * Rules:
 * - Never treat a Realtime/SSE claimed `userId` or `serverVerified=true` as proof.
 * - Server-verified chat = local API 2xx path only (trustSource === "server").
 * - Open broadcast / postgres_changes without sender_user_id → guest display.
 * - Attested self Auth UUID still allowed for presence self chrome.
 * - Remote Presence avatar_json = B3 later.
 * - API alone does NOT fully stop open-channel spoof (nick/palette residual).
 */

import type { ChatMessage, PeerPose } from "@/lib/realtime/types";

export type PresenceDisplayTier = "member" | "guest";

/** True only when claimed UUID equals the local Auth-attested member UUID. */
export function isAttestedSelfUserId(
  claimed: string | null | undefined,
  attestedSelfUserId: string | null | undefined,
): boolean {
  const c = claimed?.trim();
  const a = attestedSelfUserId?.trim();
  return Boolean(c && a && c === a);
}

/**
 * Force open-channel chat payloads to guest — strip spoofed serverVerified.
 */
export function stripOpenChatMessage(message: ChatMessage): ChatMessage {
  return {
    id: message.id,
    sessionId: message.sessionId,
    nickname: (message.nickname?.trim() || "게스트").slice(0, 16),
    body: message.body,
    createdAt: message.createdAt,
    userId: null,
    avatar: null,
    displayTier: "guest",
    serverVerified: false,
    trustSource: message.trustSource === "db" ? "db" : "open",
  };
}

/**
 * Sanitize a peer for display.
 * Remote claimed userId → stripped; custom avatar_json cleared (palette only)
 * until B3 can attest remote presence. Guest nick + avatarId kept.
 */
export function trustPeerDisplay(
  peer: PeerPose,
  attestedSelfUserId: string | null | undefined,
  selfSessionId: string | null | undefined,
): PeerPose {
  const sid = peer.sessionId?.trim() ?? "";
  const selfSid = selfSessionId?.trim() ?? "";
  const isSelf = Boolean(sid && selfSid && sid === selfSid);
  const attested =
    isSelf && isAttestedSelfUserId(peer.userId, attestedSelfUserId);

  if (attested) {
    return {
      ...peer,
      userId: attestedSelfUserId!.trim(),
      displayTier: "member",
    };
  }

  return {
    ...peer,
    userId: null,
    // Temporary: ignore remote payload avatar_json (B3 restores when attested).
    avatar: null,
    displayTier: "guest",
  };
}

/**
 * Sanitize a chat row for display.
 *
 * Member badge + custom avatar only when trustSource === "server"
 * (API response path). Never honor client-claimed serverVerified on open fanout.
 */
export function trustChatDisplay(
  message: ChatMessage,
  attestedSelfUserId: string | null | undefined,
  selfSessionId: string | null | undefined,
): ChatMessage {
  // Network / DB paths: never trust client verified flags.
  if (message.trustSource !== "server" || message.serverVerified !== true) {
    const open = stripOpenChatMessage(message);
    // Self guest palette avatar may still show via ChatDock resolveAvatar.
    if (open.sessionId === selfSessionId?.trim()) {
      return { ...open, avatar: message.avatar ?? null };
    }
    return open;
  }

  // Local API path — server stamped.
  if (message.displayTier === "member" && message.userId?.trim()) {
    const uid = message.userId.trim();
    // Defense: if somehow mismatched, still show member only with server uid.
    return {
      ...message,
      userId: uid,
      displayTier: "member",
      serverVerified: true,
      trustSource: "server",
    };
  }

  // Server-verified guest (or member without profile nick).
  const sid = message.sessionId?.trim() ?? "";
  const selfSid = selfSessionId?.trim() ?? "";
  const isSelf = Boolean(sid && selfSid && sid === selfSid);
  if (
    isSelf &&
    isAttestedSelfUserId(message.userId, attestedSelfUserId)
  ) {
    return {
      ...message,
      userId: attestedSelfUserId!.trim(),
      displayTier: "member",
      serverVerified: true,
      trustSource: "server",
    };
  }

  return {
    ...message,
    userId: null,
    avatar: isSelf ? (message.avatar ?? null) : null,
    displayTier: "guest",
    serverVerified: true,
    trustSource: "server",
  };
}
