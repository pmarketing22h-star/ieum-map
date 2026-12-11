/**
 * Extensible map overlay kinds / categories for nationwide POIs.
 * Rooms stay on `Room` + `listRooms()`; these features are map-display only.
 * Phase 2.6 nationwide: static GeoJSON (capacity hint 500+).
 */

/** Fine-grained POI taxonomy (Phase 2.6 nationwide). */
export type MapFeatureCategory =
  | "heritage"
  | "tower"
  | "architecture"
  | "mall"
  | "university"
  | "stadium"
  | "theme_park"
  | "market"
  | "park_nature"
  | "bridge"
  | "museum"
  | "rail"
  | "metro"
  | "airport";

/**
 * Layering / backward-compatible kinds.
 * Tourism categories render as `landmark`; transport keeps station/metro/airport.
 */
export type MapFeatureKind =
  | "room"
  | "landmark"
  | "station"
  | "metro"
  | "airport"
  | "festival"
  | "popup_store"
  | "venue"
  | MapFeatureCategory;

export type MapFeatureHighlight = "none" | "major" | "live";

export interface MapFeature {
  id: string;
  kind: MapFeatureKind;
  name: string;
  lat: number;
  lng: number;
  category?: MapFeatureCategory;
  /** Korean display label when available */
  nameKo?: string;
  /** Canvas sprite id registered on the MapLibre style */
  sprite?: string;
  /** Style minzoom hint */
  minzoom?: number;
  /** Higher = prefer keep when colliding */
  priority?: number;
  region?: string;
  unique?: boolean;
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

/** Combined nationwide feed (MapLibre primary). */
export const KOREA_POI_GEOJSON_URL = "/map-data/korea-poi.geojson";
/** Regional split manifest — future viewport loading; capacity ≥500. */
export const KOREA_POI_MANIFEST_URL = "/map-data/korea-poi.manifest.json";
/** @deprecated Phase 2.5 Seoul-only path — prefer KOREA_POI_GEOJSON_URL. */
export const SEOUL_POI_GEOJSON_URL = KOREA_POI_GEOJSON_URL;

/**
 * Legacy empty seed retained for callers that expect an array.
 * Prefer GeoJSON source for rendering.
 */
export const STATIC_MAP_FEATURES: readonly MapFeature[] = [];

const CATEGORIES: readonly MapFeatureCategory[] = [
  "heritage",
  "tower",
  "architecture",
  "mall",
  "university",
  "stadium",
  "theme_park",
  "market",
  "park_nature",
  "bridge",
  "museum",
  "rail",
  "metro",
  "airport",
];

export function isMapFeatureCategory(
  value: string,
): value is MapFeatureCategory {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function isMapFeatureKind(value: string): value is MapFeatureKind {
  return (
    value === "room" ||
    value === "landmark" ||
    value === "station" ||
    value === "metro" ||
    value === "airport" ||
    value === "festival" ||
    value === "popup_store" ||
    value === "venue" ||
    isMapFeatureCategory(value)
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
  const categoryRaw =
    typeof props.category === "string" ? props.category : undefined;
  return {
    id,
    kind,
    name,
    lat,
    lng,
    category:
      categoryRaw && isMapFeatureCategory(categoryRaw)
        ? categoryRaw
        : undefined,
    nameKo: typeof props.nameKo === "string" ? props.nameKo : undefined,
    sprite: typeof props.sprite === "string" ? props.sprite : undefined,
    minzoom: typeof props.minzoom === "number" ? props.minzoom : undefined,
    priority:
      typeof props.priority === "number" ? props.priority : undefined,
    region: typeof props.region === "string" ? props.region : undefined,
    unique: props.unique === true,
    source: typeof props.source === "string" ? props.source : undefined,
    license: typeof props.license === "string" ? props.license : undefined,
  };
}
