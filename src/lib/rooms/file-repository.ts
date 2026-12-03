import { randomUUID } from "crypto";
import { readRoomsFile, writeRoomsFile } from "./file-store";
import type { CreateRoomInput, Room, RoomRepository } from "./types";

export class FileRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    const rooms = await readRoomsFile();
    return rooms.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getRoom(id: string): Promise<Room | null> {
    const rooms = await readRoomsFile();
    return rooms.find((room) => room.id === id) ?? null;
  }

  async createRoom(input: CreateRoomInput): Promise<Room> {
    const rooms = await readRoomsFile();
    const room: Room = {
      id: randomUUID(),
      name: input.name.trim(),
      topic: input.topic.trim(),
      category: input.category,
      intro: input.intro.trim(),
      lat: input.lat,
      lng: input.lng,
      createdAt: new Date().toISOString(),
      createdByNickname: (input.createdByNickname ?? "게스트").trim() || "게스트",
      occupantCount: 1,
      coverUrl: input.coverUrl ?? null,
    };
    rooms.push(room);
    await writeRoomsFile(rooms);
    return room;
  }
}
