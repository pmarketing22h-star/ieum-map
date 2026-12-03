import { SAMPLE_ROOMS } from "./sample-rooms";
import type { CreateRoomInput, Room, RoomRepository } from "./types";

/**
 * Read-only in-memory fallback for Vercel serverless.
 * Never writes to disk (/var/task or /tmp).
 */
export class MemoryRoomRepository implements RoomRepository {
  private readonly rooms: Room[] = structuredClone(SAMPLE_ROOMS);

  async listRooms(): Promise<Room[]> {
    return this.rooms
      .slice()
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getRoom(id: string): Promise<Room | null> {
    return this.rooms.find((room) => room.id === id) ?? null;
  }

  async createRoom(input: CreateRoomInput): Promise<Room> {
    void input;
    throw new Error(
      "서버리스 환경에서는 파일 저장소를 쓸 수 없습니다. Supabase 연결이 필요합니다.",
    );
  }
}
