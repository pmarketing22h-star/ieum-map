export type {
  MapFeature,
  MapFeatureCategory,
  MapFeatureHighlight,
  MapFeatureKind,
} from "./features";
export {
  isMapFeatureCategory,
  isMapFeatureKind,
  STATIC_MAP_FEATURES,
  KOREA_POI_GEOJSON_URL,
  KOREA_POI_MANIFEST_URL,
  SEOUL_POI_GEOJSON_URL,
  mapFeatureFromGeoJsonProperties,
} from "./features";

export interface MapPick {
  lat: number;
  lng: number;
}

/** Camera pan request that does not bind to room selection. */
export interface MapFocusRequest {
  /** Monotonic id so identical coords still retrigger pan. */
  id: number;
  target: MapPick;
  /** Optional zoom hint (Leaflet zoom / Kakao-converted). */
  zoom?: number;
}

export type GeoErrorCode =
  | "permission_denied"
  | "position_unavailable"
  | "timeout"
  | "unsupported"
  | "unknown";

export type GeoStatus = "idle" | "locating" | "ready" | "error";

export interface PlaceSearchResult {
  id: string;
  label: string;
  sublabel?: string;
  lat: number;
  lng: number;
}
