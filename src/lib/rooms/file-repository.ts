import { randomUUID } from "crypto";
import { readRoomsFile, writeRoomsFile } from "./file-store";
import { normalizeRoomInterestSlugs } from "@/lib/matching";
import {
  generateHostToken,
  hashHostToken,
  verifyHostToken,
} from "./host-token-crypto";
import type {
  CreateRoomInput,
  CreateRoomResult,
  DeleteRoomResult,
  Room,
  RoomRepository,
  StoredRoom,
} from "./types";
import { toPublicRoom } from "./types";

export class FileRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    const rooms = await readRoomsFile();
    return rooms
      .map((room) => toPublicRoom(room))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getRoom(id: string): Promise<Room | null> {
    const rooms = await readRoomsFile();
    const room = rooms.find((item) => item.id === id);
    return room ? toPublicRoom(room) : null;
  }

  async createRoom(input: CreateRoomInput): Promise<CreateRoomResult> {
    const rooms = (await readRoomsFile()) as StoredRoom[];
    const hostToken = generateHostToken();
    const room: StoredRoom = {
      id: randomUUID(),
      name: input.name.trim(),
      topic: input.topic.trim(),
      category: input.category,
      intro: input.intro.trim(),
      lat: input.lat,
      lng: input.lng,
      createdAt: new Date().toISOString(),
      createdByNickname: (input.createdByNickname ?? "게스트").trim() || "게스트",
      createdByUserId: input.createdByUserId ?? null,
      occupantCount: 1,
      coverUrl: input.coverUrl ?? null,
      interestSlugs: normalizeRoomInterestSlugs(input.interestSlugs),
      hostTokenHash: hashHostToken(hostToken),
    };
    rooms.push(room);
    await writeRoomsFile(rooms);
    return { room: toPublicRoom(room), hostToken };
  }

  async deleteRoom(id: string, hostToken: string): Promise<DeleteRoomResult> {
    const rooms = (await readRoomsFile()) as StoredRoom[];
    const index = rooms.findIndex((item) => item.id === id);
    if (index < 0) return { ok: false, reason: "not_found" };

    const stored = rooms[index];
    if (!stored.hostTokenHash) {
      return { ok: false, reason: "no_host_token" };
    }
    if (!verifyHostToken(hostToken, stored.hostTokenHash)) {
      return { ok: false, reason: "forbidden" };
    }

    const room = toPublicRoom(stored);
    const coverUrl = stored.coverUrl ?? null;
    rooms.splice(index, 1);
    await writeRoomsFile(rooms);
    return { ok: true, room, coverUrl };
  }
}
