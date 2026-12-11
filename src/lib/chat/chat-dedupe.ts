/**
 * Phase 5.5.4 B2.2 A — order-independent chat dedupe / trust upgrade.
 * Unverified broadcast must not block later verified DB; verified never
 * overwritten by open fanout.
 */

import type { ChatMessage } from "@/lib/realtime/types";

/** Higher = more trusted provenance for the same message id. */
export function chatTrustRank(message: ChatMessage): number {
  const uid = message.userId?.trim();
  if (
    message.trustSource === "db" &&
    message.displayTier === "member" &&
    uid
  ) {
    return 40;
  }
  if (message.trustSource === "server" && message.serverVerified === true) {
    return message.displayTier === "member" && uid ? 30 : 25;
  }
  if (message.trustSource === "db") return 10;
  return 0; // open / unknown
}

export type RememberChatResult = "added" | "upgraded" | "ignored";

/**
 * Insert or upgrade by id. Returns whether callers should emit UI update.
 */
export function rememberChatMessage(
  messages: ChatMessage[],
  incoming: ChatMessage,
  limit = 40,
): { messages: ChatMessage[]; result: RememberChatResult } {
  const id = incoming.id?.trim();
  if (!id) return { messages, result: "ignored" };

  const idx = messages.findIndex((m) => m.id === id);
  if (idx < 0) {
    return {
      messages: [...messages, incoming].slice(-limit),
      result: "added",
    };
  }

  const existing = messages[idx]!;
  if (chatTrustRank(incoming) > chatTrustRank(existing)) {
    const next = messages.slice();
    next[idx] = {
      ...incoming,
      // Keep earlier createdAt if newer payload lacks a sensible stamp.
      createdAt: incoming.createdAt || existing.createdAt,
    };
    return { messages: next, result: "upgraded" };
  }

  return { messages, result: "ignored" };
}
