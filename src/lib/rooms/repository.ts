import { hasSupabaseEnv } from "@/lib/supabase/client";
import { FileRoomRepository } from "./file-repository";
import { SupabaseRoomRepository } from "./supabase-repository";
import type { CreateRoomInput, Room, RoomRepository } from "./types";

let cached: RoomRepository | null = null;

export function getRoomRepository(): RoomRepository {
  if (cached) return cached;
  cached = hasSupabaseEnv()
    ? new SupabaseRoomRepository()
    : new FileRoomRepository();
  return cached;
}

export function getRoomsPersistenceMode(): "supabase" | "file" {
  return hasSupabaseEnv() ? "supabase" : "file";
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
