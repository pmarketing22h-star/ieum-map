import { hasSupabaseEnv } from "@/lib/supabase/client";
import { FileRoomRepository } from "./file-repository";
import { HybridRoomRepository } from "./hybrid-repository";
import { SupabaseRoomRepository } from "./supabase-repository";
import type { CreateRoomInput, Room, RoomRepository } from "./types";

let cached: RoomRepository | null = null;

export function getRoomRepository(): RoomRepository {
  if (cached) return cached;
  if (hasSupabaseEnv()) {
    cached = new HybridRoomRepository(
      new SupabaseRoomRepository(),
      new FileRoomRepository(),
    );
  } else {
    cached = new FileRoomRepository();
  }
  return cached;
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

export async function createRoom(input: CreateRoomInput): Promise<Room> {
  return getRoomRepository().createRoom(input);
}
