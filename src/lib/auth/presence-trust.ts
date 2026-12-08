/**
 * Phase 5.5.4 B1 — presence / chat display trust.
 *
 * Rules:
 * - Never treat a Realtime/SSE claimed `userId` as attested identity.
 * - Attested member = local Auth UUID on the trusted session path only.
 * - Unverified remotes render as guests (no profiles_public enrich, no 회원 badge).
 * - Does NOT fully stop remote spoof of nick / palette / payload avatar_json
 *   until B2/B3 server attest + tickets.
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
 * Sanitize a peer for display.
 * Remote claimed userId → stripped; custom avatar_json cleared (palette only)
 * until B2/B3 can attest remote members. Guest nick + avatarId kept.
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
    // Temporary: ignore remote payload avatar_json so spoofed UUID+json
    // cannot paint a member lookalike. Palette avatarId / nick remain.
    avatar: null,
    displayTier: "guest",
  };
}

/**
 * Sanitize a chat row for display.
 * Self + attested Auth UUID → member; everyone else → guest (strip UUID).
 */
export function trustChatDisplay(
  message: ChatMessage,
  attestedSelfUserId: string | null | undefined,
  selfSessionId: string | null | undefined,
): ChatMessage {
  const sid = message.sessionId?.trim() ?? "";
  const selfSid = selfSessionId?.trim() ?? "";
  const isSelf = Boolean(sid && selfSid && sid === selfSid);
  const attested =
    isSelf && isAttestedSelfUserId(message.userId, attestedSelfUserId);

  if (attested) {
    return {
      ...message,
      userId: attestedSelfUserId!.trim(),
      displayTier: "member",
    };
  }

  return {
    ...message,
    userId: null,
    avatar: isSelf ? (message.avatar ?? null) : null,
    displayTier: "guest",
  };
}
