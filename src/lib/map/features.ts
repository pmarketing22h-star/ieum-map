/**
 * Extensible map overlay kinds for festivals / popups / venues / transport.
 * Rooms stay on `Room` + `listRooms()`; these features are map-display only.
 * Phase 2.5 seeds static Seoul landmarks / stations / airports via GeoJSON.
 */

export type MapFeatureKind =
  | "room"
  | "landmark"
  | "station"
  | "metro"
  | "airport"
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
  /** Korean display label when available */
  nameKo?: string;
  /** Canvas sprite id registered on the MapLibre style */
  sprite?: string;
  /** Style minzoom hint */
  minzoom?: number;
  /** Higher = prefer keep when colliding */
  priority?: number;
  /** ISO date; festival / popup_store only */
  startsAt?: string;
  endsAt?: string;
  highlight?: MapFeatureHighlight;
  href?: string;
  /** When an event is bound to a room pin */
  roomId?: string;
  source?: string;
  license?: string;
}

/** In-repo static POI feed (Phase 2.5). */
export const SEOUL_POI_GEOJSON_URL = "/map-data/seoul-poi.geojson";

/**
 * Legacy empty seed retained for callers that expect an array.
 * Prefer `SEOUL_POI_GEOJSON_URL` + MapLibre GeoJSON source for rendering.
 */
export const STATIC_MAP_FEATURES: readonly MapFeature[] = [];

export function isMapFeatureKind(value: string): value is MapFeatureKind {
  return (
    value === "room" ||
    value === "landmark" ||
    value === "station" ||
    value === "metro" ||
    value === "airport" ||
    value === "festival" ||
    value === "popup_store" ||
    value === "venue"
  );
}

export function mapFeatureFromGeoJsonProperties(
  props: Record<string, unknown>,
  lat: number,
  lng: number,
): MapFeature | null {
  const kind = typeof props.kind === "string" ? props.kind : "";
  if (!isMapFeatureKind(kind) || kind === "room") return null;
  const id = typeof props.id === "string" ? props.id : null;
  const name = typeof props.name === "string" ? props.name : null;
  if (!id || !name) return null;
  return {
    id,
    kind,
    name,
    lat,
    lng,
    nameKo: typeof props.nameKo === "string" ? props.nameKo : undefined,
    sprite: typeof props.sprite === "string" ? props.sprite : undefined,
    minzoom:
      typeof props.minzoom === "number" ? props.minzoom : undefined,
    priority:
      typeof props.priority === "number" ? props.priority : undefined,
    source: typeof props.source === "string" ? props.source : undefined,
    license: typeof props.license === "string" ? props.license : undefined,
  };
}
