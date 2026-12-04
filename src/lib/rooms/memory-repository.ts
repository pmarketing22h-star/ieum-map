import { SAMPLE_ROOMS } from "./sample-rooms";
import { verifyHostToken } from "./host-token-crypto";
import type {
  CreateRoomInput,
  CreateRoomResult,
  DeleteRoomResult,
  Room,
  RoomRepository,
  StoredRoom,
} from "./types";
import { toPublicRoom } from "./types";

/**
 * In-memory fallback for Vercel serverless when file store is unavailable.
 * Sample seed rooms have no host token → not deletable.
 * Create still fails without Supabase (read-only demo samples).
 */
export class MemoryRoomRepository implements RoomRepository {
  private readonly rooms: StoredRoom[] = structuredClone(SAMPLE_ROOMS).map(
    (room) => ({ ...room, hostTokenHash: null }),
  );

  async listRooms(): Promise<Room[]> {
    return this.rooms
      .map((room) => toPublicRoom(room))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getRoom(id: string): Promise<Room | null> {
    const room = this.rooms.find((item) => item.id === id);
    return room ? toPublicRoom(room) : null;
  }

  async createRoom(input: CreateRoomInput): Promise<CreateRoomResult> {
    void input;
    throw new Error(
      "서버리스 환경에서는 파일 저장소를 쓸 수 없습니다. Supabase 연결이 필요합니다.",
    );
  }

  async deleteRoom(id: string, hostToken: string): Promise<DeleteRoomResult> {
    const index = this.rooms.findIndex((item) => item.id === id);
    if (index < 0) return { ok: false, reason: "not_found" };

    const stored = this.rooms[index];
    if (!stored.hostTokenHash) {
      return { ok: false, reason: "no_host_token" };
    }
    if (!verifyHostToken(hostToken, stored.hostTokenHash)) {
      return { ok: false, reason: "forbidden" };
    }

    const room = toPublicRoom(stored);
    const coverUrl = stored.coverUrl ?? null;
    this.rooms.splice(index, 1);
    return { ok: true, room, coverUrl };
  }
}
