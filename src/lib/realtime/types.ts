import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { AvatarId } from "@/lib/guest/identity";

export type Facing = -1 | 1;

export const MAX_CHAT_LENGTH = 160;
export const MAX_CHAT_HISTORY = 40;

export interface PeerPose {
  sessionId: string;
  nickname: string;
  avatarId: AvatarId;
  /**
   * Claimed Auth UUID from Realtime/SSE — NOT proof of identity.
   * Phase 5.5.4 B1: enrich / 회원 badge only when displayTier === "member"
   * (local Auth-attested). Remotes stay guest until B2/B3.
   */
  userId?: string | null;
  /**
   * Full pixel avatar (6 keys). Prefer over avatarId when present.
   * Remote unverified peers: cleared client-side (palette only) in B1.
   */
  avatar?: PixelAvatarConfig | null;
  /** Display trust after B1 sanitize. Omit/unset = treat as guest. */
  displayTier?: "member" | "guest";
  x: number;
  y: number;
  facing: Facing;
  updatedAt: number;
}

export interface LocalPose {
  x: number;
  y: number;
  facing: Facing;
}

/** Where a chat row came from — never trust client-claimed "server". */
export type ChatTrustSource = "server" | "open" | "db";

export interface ChatMessage {
  id: string;
  sessionId: string;
  nickname: string;
  body: string;
  createdAt: number;
  /**
   * Auth UUID — only trust when trustSource === "server" (API response path).
   * Open Realtime / DB rows without sender_user_id must not set this for peers.
   */
  userId?: string | null;
  /** Pixel avatar — only for server-verified member chat (self API path in B2). */
  avatar?: PixelAvatarConfig | null;
  /** Display trust after sanitize. Omit/unset = treat as guest. */
  displayTier?: "member" | "guest";
  /**
   * True only on the local API 2xx response path. Network payloads that set
   * this MUST be stripped (never trust client verified=true).
   */
  serverVerified?: boolean;
  /** Provenance after sanitize. Network fanout → "open"; postgres → "db". */
  trustSource?: ChatTrustSource;
}

/** Result of publishChat — includes friendly rate-limit errors. */
export type PublishChatResult =
  | { ok: true; message: ChatMessage }
  | { ok: false; error?: string; status?: number };

export type RoomSyncEvent =
  | {
      type: "snapshot";
      peers: PeerPose[];
      occupancy: number;
      messages: ChatMessage[];
    }
  | { type: "peer_join"; peer: PeerPose; occupancy: number }
  | { type: "peer_leave"; sessionId: string; occupancy: number }
  | { type: "peer_move"; peer: PeerPose; occupancy: number }
  | { type: "chat"; message: ChatMessage }
  | { type: "room_closed"; roomId: string };

export interface RoomSyncChannel {
  readonly transport: "sse" | "supabase";
  publishMove(pose: LocalPose): void;
  publishChat(body: string): Promise<PublishChatResult>;
  subscribe(handler: (event: RoomSyncEvent) => void): () => void;
  disconnect(): Promise<void>;
}

export function sanitizeChatBody(raw: string): string | null {
  const body = raw.replace(/\s+/g, " ").trim();
  if (!body) return null;
  return body.slice(0, MAX_CHAT_LENGTH);
}
