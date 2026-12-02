import type { CreateRoomInput, Room } from "./types";

export async function fetchRooms(): Promise<Room[]> {
  const res = await fetch("/api/rooms", { cache: "no-store" });
  if (!res.ok) throw new Error("rooms fetch failed");
  const data = (await res.json()) as { rooms: Room[] };
  return data.rooms;
}

export async function postRoom(input: CreateRoomInput): Promise<Room> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as { room?: Room; error?: string };
  if (!res.ok || !data.room) {
    throw new Error(data.error ?? "방 만들기에 실패했습니다.");
  }
  return data.room;
}

export { getOrCreateNickname as getGuestNickname } from "@/lib/guest/identity";
