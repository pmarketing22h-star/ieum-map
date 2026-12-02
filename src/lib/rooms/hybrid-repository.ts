import type { CreateRoomInput, Room, RoomRepository } from "./types";

/**
 * Prefer primary (Supabase); on failure fall back to secondary (file)
 * so the map keeps working while DB grants/migrations catch up.
 */
export class HybridRoomRepository implements RoomRepository {
  constructor(
    private readonly primary: RoomRepository,
    private readonly secondary: RoomRepository,
  ) {}

  async listRooms(): Promise<Room[]> {
    try {
      return await this.primary.listRooms();
    } catch (error) {
      console.error("Primary room list failed; using fallback", error);
      return this.secondary.listRooms();
    }
  }

  async getRoom(id: string): Promise<Room | null> {
    try {
      const room = await this.primary.getRoom(id);
      if (room) return room;
    } catch (error) {
      console.error("Primary getRoom failed; trying fallback", error);
    }
    return this.secondary.getRoom(id);
  }

  async createRoom(input: CreateRoomInput): Promise<Room> {
    try {
      return await this.primary.createRoom(input);
    } catch (error) {
      console.error("Primary createRoom failed; using fallback", error);
      return this.secondary.createRoom(input);
    }
  }
}
