import { hasSupabaseEnv } from "@/lib/supabase/client";
import { canUseFileRoomStore } from "./file-store";
import { FileRoomRepository } from "./file-repository";
import { HybridRoomRepository } from "./hybrid-repository";
import { MemoryRoomRepository } from "./memory-repository";
import { SupabaseRoomRepository } from "./supabase-repository";
import type {
  CreateRoomInput,
  CreateRoomResult,
  DeleteRoomResult,
  Room,
  RoomRepository,
} from "./types";

let cached: RoomRepository | null = null;

function createSecondaryRepository(): RoomRepository {
  // Local/dev: durable file store under data/rooms.json.
  // Vercel Preview/Production: never mkdir/write under /var/task — memory only.
  return canUseFileRoomStore()
    ? new FileRoomRepository()
    : new MemoryRoomRepository();
}

export function getRoomRepository(): RoomRepository {
  if (cached) return cached;
  if (hasSupabaseEnv()) {
    cached = new HybridRoomRepository(
      new SupabaseRoomRepository(),
      createSecondaryRepository(),
    );
  } else {
    cached = createSecondaryRepository();
  }
  return cached;
}

/** Test helper — clear singleton between smoke runs. */
export function resetRoomRepositoryCache(): void {
  cached = null;
}

export function getRoomsPersistenceMode(): "supabase" | "file" | "hybrid" {
  return hasSupabaseEnv() ? "hybrid" : "file";
}

export async function listRooms(): Promise<Room[]> {
  return getRoomRepository().listRooms();
}

export async function getRoom(id: string): Promise<Room | null> {
  return getRoomRepository().getRoom(id);
}

export async function createRoom(
  input: CreateRoomInput,
): Promise<CreateRoomResult> {
  return getRoomRepository().createRoom(input);
}

export async function deleteRoom(
  id: string,
  hostToken: string,
): Promise<DeleteRoomResult> {
  return getRoomRepository().deleteRoom(id, hostToken);
}
