import { SAMPLE_ROOMS } from "./sample-rooms";
import type { Room, RoomRepository } from "./types";

/**
 * In-memory room source for phase 1.
 * Later: replace with SupabaseRoomRepository implementing the same interface.
 */
class SampleRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    return SAMPLE_ROOMS;
  }

  async getRoom(id: string): Promise<Room | null> {
    return SAMPLE_ROOMS.find((room) => room.id === id) ?? null;
  }
}

export const roomRepository: RoomRepository = new SampleRoomRepository();

export async function listRooms(): Promise<Room[]> {
  return roomRepository.listRooms();
}

export async function getRoom(id: string): Promise<Room | null> {
  return roomRepository.getRoom(id);
}
