/**
 * Extensible map overlay kinds for festivals / popups / venues.
 * Phase 2 / 2.1: structure only — no festival API, no DB writes.
 * Rooms stay on `Room` + `listRooms()`; these features are map-display only.
 * MapLibre + Leaflet both render rooms via shared marker markup; MapFeature
 * overlays can attach later without changing room APIs.
 */

export type MapFeatureKind =
  | "room"
  | "landmark"
  | "festival"
  | "popup_store"
  | "venue";

export type MapFeatureHighlight = "none" | "major" | "live";

export interface MapFeature {
  id: string;
  kind: MapFeatureKind;
  name: string;
  lat: number;
  lng: number;
  /** ISO date; festival / popup_store only */
  startsAt?: string;
  endsAt?: string;
  highlight?: MapFeatureHighlight;
  href?: string;
  /** When an event is bound to a room pin */
  roomId?: string;
}

/**
 * Static / CMS-ready list. Empty in Phase 2 — Phase 3 may seed landmarks
 * and wire FeaturePreview without touching room create/delete APIs.
 */
export const STATIC_MAP_FEATURES: readonly MapFeature[] = [];

export function isMapFeatureKind(value: string): value is MapFeatureKind {
  return (
    value === "room" ||
    value === "landmark" ||
    value === "festival" ||
    value === "popup_store" ||
    value === "venue"
  );
}
