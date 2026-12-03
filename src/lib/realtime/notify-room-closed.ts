import { hubCloseRoom } from "./hub";
import {
  getSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/client";

/**
 * Notify occupants that the room was deleted.
 * - SSE hub: in-process broadcast + bucket clear
 * - Supabase: best-effort broadcast on room-sync channel via service role
 */
export async function notifyRoomClosed(roomId: string): Promise<void> {
  // Always clear local SSE hub for this instance (no-op if unused).
  try {
    hubCloseRoom(roomId);
  } catch (error) {
    console.error("[ieum-rooms] hubCloseRoom failed", error);
  }

  if (!hasSupabaseEnv() || !hasSupabaseAdminEnv()) return;

  try {
    const admin = getSupabaseAdminClient();
    const channel = admin.channel(`room-sync:${roomId}`, {
      config: { broadcast: { self: false } },
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("room_closed broadcast subscribe timeout"));
      }, 2500);
      void channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timeout);
          resolve();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timeout);
          reject(new Error(`room_closed subscribe ${status}`));
        }
      });
    });

    await channel.send({
      type: "broadcast",
      event: "room_closed",
      payload: { roomId },
    });
    await admin.removeChannel(channel);
  } catch (error) {
    // Room is already deleted — notify is best-effort.
    console.error("[ieum-rooms] room_closed realtime notify failed", error);
  }
}
