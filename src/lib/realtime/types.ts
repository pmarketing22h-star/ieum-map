import type { AvatarId } from "@/lib/guest/identity";

export type Facing = -1 | 1;

export interface PeerPose {
  sessionId: string;
  nickname: string;
  avatarId: AvatarId;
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

export type RoomSyncEvent =
  | { type: "snapshot"; peers: PeerPose[]; occupancy: number }
  | { type: "peer_join"; peer: PeerPose; occupancy: number }
  | { type: "peer_leave"; sessionId: string; occupancy: number }
  | { type: "peer_move"; peer: PeerPose; occupancy: number };

export interface RoomSyncChannel {
  readonly transport: "sse" | "supabase";
  publishMove(pose: LocalPose): void;
  subscribe(handler: (event: RoomSyncEvent) => void): () => void;
  disconnect(): Promise<void>;
}

export interface JoinPayload {
  roomId: string;
  sessionId: string;
  nickname: string;
  avatarId: AvatarId;
  x: number;
  y: number;
  facing: Facing;
}
