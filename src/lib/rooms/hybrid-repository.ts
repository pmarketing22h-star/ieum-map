import type { CreateRoomInput, Room, RoomRepository } from "./types";

/**
 * Prefer primary (Supabase); on failure fall back to secondary
 * (local file, or in-memory samples on Vercel) so the map keeps loading.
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
      try {
        return await this.secondary.listRooms();
      } catch (fallbackError) {
        console.error(
          "Fallback room list failed; returning empty list",
          fallbackError,
        );
        return [];
      }
    }
  }

  async getRoom(id: string): Promise<Room | null> {
    try {
      const room = await this.primary.getRoom(id);
      if (room) return room;
    } catch (error) {
      console.error("Primary getRoom failed; trying fallback", error);
    }
    try {
      return await this.secondary.getRoom(id);
    } catch (fallbackError) {
      console.error("Fallback getRoom failed", fallbackError);
      return null;
    }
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
