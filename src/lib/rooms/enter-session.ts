import type { Room } from "./types";

const ENTER_KEY = "ieum-map-enter-room-v1";

interface EnterSnapshot {
  room: Room;
  savedAt: number;
}

function isRoom(value: unknown): value is Room {
  if (!value || typeof value !== "object") return false;
  const room = value as Room;
  return (
    typeof room.id === "string" &&
    typeof room.name === "string" &&
    Number.isFinite(room.lat) &&
    Number.isFinite(room.lng)
  );
}

/** Stash room payload before soft-nav so /room/[id] can paint without a blank Suspense swap. */
export function writeEnterRoom(room: Room): void {
  if (typeof window === "undefined") return;
  try {
    const payload: EnterSnapshot = { room, savedAt: Date.now() };
    window.sessionStorage.setItem(ENTER_KEY, JSON.stringify(payload));
  } catch {
    // quota / private mode
  }
}

export function readEnterRoom(roomId: string): Room | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ENTER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EnterSnapshot>;
    if (!isRoom(parsed.room) || parsed.room.id !== roomId) return null;
    return parsed.room;
  } catch {
    return null;
  }
}

export function clearEnterRoom(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ENTER_KEY);
  } catch {
    // ignore
  }
}
