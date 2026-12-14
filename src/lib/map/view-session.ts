import { DEFAULT_ZOOM, SEOUL_CENTER } from "@/lib/rooms/sample-rooms";
import type { Room } from "@/lib/rooms/types";

const STORAGE_KEY = "ieum-map-view-session-v1";
/** Session tombstones so stale RSC/SSR room lists cannot resurrect a deleted pin. */
const DELETED_ROOMS_KEY = "ieum-map-deleted-rooms-v1";

export interface MapView {
  lat: number;
  lng: number;
  zoom: number;
}

export interface MapViewSession {
  view: MapView;
  rooms: Room[];
  selectedId: string | null;
}

export const DEFAULT_MAP_VIEW: MapView = {
  lat: SEOUL_CENTER.lat,
  lng: SEOUL_CENTER.lng,
  zoom: DEFAULT_ZOOM,
};

function isView(value: unknown): value is MapView {
  if (!value || typeof value !== "object") return false;
  const v = value as MapView;
  return (
    Number.isFinite(v.lat) &&
    Number.isFinite(v.lng) &&
    Number.isFinite(v.zoom) &&
    v.zoom >= 1 &&
    v.zoom <= 20
  );
}

function isRoomArray(value: unknown): value is Room[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as Room).id === "string" &&
        typeof (item as Room).name === "string" &&
        Number.isFinite((item as Room).lat) &&
        Number.isFinite((item as Room).lng),
    )
  );
}

function readDeletedRoomIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(DELETED_ROOMS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((id): id is string => typeof id === "string" && id.length > 0),
    );
  } catch {
    return new Set();
  }
}

function writeDeletedRoomIds(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      DELETED_ROOMS_KEY,
      JSON.stringify([...ids]),
    );
  } catch {
    // quota / private mode
  }
}

/** Mark a room deleted so merge/list cannot revive it from a stale server payload. */
export function markRoomDeleted(roomId: string): void {
  if (!roomId) return;
  const ids = readDeletedRoomIds();
  if (ids.has(roomId)) return;
  ids.add(roomId);
  writeDeletedRoomIds(ids);
}

export function isRoomDeleted(roomId: string): boolean {
  if (!roomId) return false;
  return readDeletedRoomIds().has(roomId);
}

export function listDeletedRoomIds(): string[] {
  return [...readDeletedRoomIds()];
}

/** Drop tombstone after a live server list confirms the room is gone (optional GC). */
export function clearRoomDeleted(roomId: string): void {
  if (!roomId) return;
  const ids = readDeletedRoomIds();
  if (!ids.delete(roomId)) return;
  writeDeletedRoomIds(ids);
}

/**
 * Merge server rooms with cached client rooms (keep optimistic creates).
 * Tombstoned ids are always excluded — stale SSR after soft-nav delete
 * must not put the pin back on the map.
 */
export function mergeRoomLists(server: Room[], cached: Room[] | undefined): Room[] {
  const deleted = readDeletedRoomIds();
  const filterDeleted = (rooms: Room[]) =>
    rooms.filter((room) => !deleted.has(room.id));

  if (!cached?.length) return filterDeleted(server.slice());

  const byId = new Map<string, Room>();
  for (const room of filterDeleted(cached)) byId.set(room.id, room);
  for (const room of filterDeleted(server)) byId.set(room.id, room);
  for (const room of filterDeleted(cached)) {
    if (!server.some((item) => item.id === room.id)) {
      byId.set(room.id, room);
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
}

/** Remove a room from the map session + tombstone it (host delete / room_closed). */
export function removeRoomFromMapSession(roomId: string): void {
  if (!roomId) return;
  markRoomDeleted(roomId);
  const session = readMapViewSession();
  if (!session) return;
  writeMapViewSession({
    ...session,
    rooms: session.rooms.filter((item) => item.id !== roomId),
    selectedId: session.selectedId === roomId ? null : session.selectedId,
  });
}

export function readMapViewSession(): MapViewSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MapViewSession>;
    if (!isView(parsed.view)) return null;
    const deleted = readDeletedRoomIds();
    const rooms = isRoomArray(parsed.rooms)
      ? parsed.rooms.filter((room) => !deleted.has(room.id))
      : [];
    return {
      view: parsed.view,
      rooms,
      selectedId:
        typeof parsed.selectedId === "string" || parsed.selectedId === null
          ? parsed.selectedId && deleted.has(parsed.selectedId)
            ? null
            : parsed.selectedId
          : null,
    };
  } catch {
    return null;
  }
}

export function writeMapViewSession(session: MapViewSession): void {
  if (typeof window === "undefined") return;
  try {
    const deleted = readDeletedRoomIds();
    const rooms = session.rooms.filter((room) => !deleted.has(room.id));
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...session,
        rooms,
        selectedId:
          session.selectedId && deleted.has(session.selectedId)
            ? null
            : session.selectedId,
      }),
    );
  } catch {
    // quota / private mode — ignore
  }
}
