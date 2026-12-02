import type { GuestIdentity } from "@/lib/guest/identity";
import { hasSupabaseEnv } from "@/lib/rooms/supabase-repository";
import { createSseRoomChannel } from "./sse-channel";
import { createSupabaseRoomChannel } from "./supabase-channel";
import type { LocalPose, RoomSyncChannel } from "./types";

export function resolveRealtimeTransport(): "sse" | "supabase" {
  return hasSupabaseEnv() ? "supabase" : "sse";
}

export function connectRoomChannel(
  roomId: string,
  identity: GuestIdentity,
  spawn: LocalPose,
): RoomSyncChannel {
  if (hasSupabaseEnv()) {
    return createSupabaseRoomChannel(roomId, identity, spawn);
  }
  return createSseRoomChannel(roomId, identity, spawn);
}
