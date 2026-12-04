import { clearHostToken, saveHostToken } from "./host-token";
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
  const data = (await res.json()) as {
    room?: Room;
    hostToken?: string;
    error?: string;
  };
  if (!res.ok || !data.room) {
    throw new Error(data.error ?? "방 만들기에 실패했습니다.");
  }
  if (typeof data.hostToken === "string" && data.hostToken) {
    saveHostToken(data.room.id, data.hostToken);
  } else if (typeof window !== "undefined") {
    // Create succeeded but no host token → delete button will never appear.
    console.warn(
      "[ieum-rooms] create response missing hostToken; room delete UI will stay hidden",
      data.room.id,
    );
  }
  return data.room;
}

export async function deleteRoomRequest(
  roomId: string,
  hostToken: string,
): Promise<void> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      "x-host-token": hostToken,
    },
    body: JSON.stringify({ hostToken }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? "방 삭제에 실패했습니다.");
  }
  clearHostToken(roomId);
}

export { getOrCreateNickname as getGuestNickname } from "@/lib/guest/identity";
export {
  clearHostToken,
  getHostToken,
  hasHostToken,
  saveHostToken,
} from "./host-token";
