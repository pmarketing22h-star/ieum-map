/**
 * Phase 5.5.4 B1/B2/B2.2F — presence / chat display trust.
 *
 * - Never trust Realtime/SSE claimed userId or serverVerified=true.
 * - Local API 2xx: trustSource === "server".
 * - DB / postgres_changes: member only when trust gate ON + non-null
 *   sender_user_id (see db-trust.ts). No nick-only trust. No backfill.
 * - Open Realtime broadcast: NOT display content (signal→DB fetch only).
 *   stripOpenChatMessage remains a belt for any leaked open payloads.
 * - SSE chat: only via server hubPublishChatFanout after persist.
 * - Remote Presence avatar_json = B3 later.
 */

import { isDbMemberChatTrustEnabled } from "@/lib/chat/db-trust";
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
 * Never keep broadcast sender_user_id / avatar / member tier.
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
 * until B3 can attest remote presence.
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
    avatar: null,
    displayTier: "guest",
  };
}

/**
 * Sanitize a chat row for display.
 *
 * Member badge + custom avatar when:
 * - trustSource === "server" && serverVerified (local API 2xx), or
 * - trustSource === "db" && gate ON && userId already attested from DB row mapper
 *
 * Never honor client-claimed serverVerified on open fanout.
 */
export function trustChatDisplay(
  message: ChatMessage,
  attestedSelfUserId: string | null | undefined,
  selfSessionId: string | null | undefined,
): ChatMessage {
  // DB-attested (only if mapper already set member under gate).
  if (message.trustSource === "db") {
    if (
      isDbMemberChatTrustEnabled() &&
      message.displayTier === "member" &&
      message.userId?.trim()
    ) {
      return {
        ...message,
        userId: message.userId.trim(),
        displayTier: "member",
        serverVerified: false,
        trustSource: "db",
      };
    }
    // Gate off or null sender → unattested/legacy/guest (body kept).
    return stripOpenChatMessage({ ...message, trustSource: "db" });
  }

  // Open / unknown network paths.
  if (message.trustSource !== "server" || message.serverVerified !== true) {
    const open = stripOpenChatMessage(message);
    if (open.sessionId === selfSessionId?.trim()) {
      return { ...open, avatar: message.avatar ?? null };
    }
    return open;
  }

  // Local API path — server stamped.
  if (message.displayTier === "member" && message.userId?.trim()) {
    const uid = message.userId.trim();
    return {
      ...message,
      userId: uid,
      displayTier: "member",
      serverVerified: true,
      trustSource: "server",
    };
  }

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
