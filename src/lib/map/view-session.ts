import { DEFAULT_ZOOM, SEOUL_CENTER } from "@/lib/rooms/sample-rooms";
import type { Room } from "@/lib/rooms/types";

const STORAGE_KEY = "ieum-map-view-session-v1";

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

/** Merge server rooms with cached client rooms (keep optimistic creates). */
export function mergeRoomLists(server: Room[], cached: Room[] | undefined): Room[] {
  if (!cached?.length) return server.slice();
  const byId = new Map<string, Room>();
  for (const room of cached) byId.set(room.id, room);
  for (const room of server) byId.set(room.id, room);
  for (const room of cached) {
    if (!server.some((item) => item.id === room.id)) {
      byId.set(room.id, room);
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
}

export function readMapViewSession(): MapViewSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MapViewSession>;
    if (!isView(parsed.view)) return null;
    return {
      view: parsed.view,
      rooms: isRoomArray(parsed.rooms) ? parsed.rooms : [],
      selectedId:
        typeof parsed.selectedId === "string" || parsed.selectedId === null
          ? parsed.selectedId
          : null,
    };
  } catch {
    return null;
  }
}

export function writeMapViewSession(session: MapViewSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // quota / private mode — ignore
  }
}
