import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { AvatarId } from "@/lib/guest/identity";

export type Facing = -1 | 1;

export const MAX_CHAT_LENGTH = 160;
export const MAX_CHAT_HISTORY = 40;

export interface PeerPose {
  sessionId: string;
  nickname: string;
  avatarId: AvatarId;
  /** Auth UUID when peer is a member — resolve latest nick/avatar via profiles_public. */
  userId?: string | null;
  /**
   * Full pixel avatar (6 keys). Prefer over avatarId when present.
   * Peers may also refresh this from profiles_public by userId.
   */
  avatar?: PixelAvatarConfig | null;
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

export interface ChatMessage {
  id: string;
  sessionId: string;
  nickname: string;
  body: string;
  createdAt: number;
  /** Auth UUID when sender is a member (live broadcast; not in DB until SQL). */
  userId?: string | null;
  /** Pixel avatar snapshot for live chat bubbles. */
  avatar?: PixelAvatarConfig | null;
}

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
  publishChat(body: string): Promise<boolean>;
  subscribe(handler: (event: RoomSyncEvent) => void): () => void;
  disconnect(): Promise<void>;
}

export function sanitizeChatBody(raw: string): string | null {
  const body = raw.replace(/\s+/g, " ").trim();
  if (!body) return null;
  return body.slice(0, MAX_CHAT_LENGTH);
}
