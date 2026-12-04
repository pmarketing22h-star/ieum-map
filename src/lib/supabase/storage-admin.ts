import { parseRoomCoverStoragePath } from "@/lib/rooms/cover-url";
import {
  getSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from "./admin";
import { ROOM_COVERS_BUCKET } from "./storage";

/**
 * Best-effort Storage remove after DB delete succeeded.
 * Server-only. Skips demo `/covers/*`. Failures are logged; do not roll back DB.
 */
export async function removeRoomCoverObject(
  coverUrl: string | null | undefined,
): Promise<{ attempted: boolean; removed: boolean; error?: string }> {
  if (!coverUrl?.trim()) {
    return { attempted: false, removed: false };
  }
  const objectPath = parseRoomCoverStoragePath(coverUrl);
  if (!objectPath) {
    return { attempted: false, removed: false };
  }
  if (!hasSupabaseAdminEnv()) {
    return {
      attempted: true,
      removed: false,
      error: "SUPABASE_SERVICE_ROLE_KEY missing; skipped Storage remove",
    };
  }
  try {
    const { error } = await getSupabaseAdminClient()
      .storage.from(ROOM_COVERS_BUCKET)
      .remove([objectPath]);
    if (error) {
      console.error("[ieum-rooms] cover storage remove failed", error);
      return { attempted: true, removed: false, error: error.message };
    }
    return { attempted: true, removed: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[ieum-rooms] cover storage remove exception", error);
    return { attempted: true, removed: false, error: message };
  }
}
