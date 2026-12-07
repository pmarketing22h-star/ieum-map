/**
 * Basemap config for IEUM Phase 2.1 / 2.2.
 *
 * Phase 2 Preview: Carto Dark Matter CDN hit "API KEY REQUIRED" — do not rewire
 * without a real account/key.
 *
 * Phase 2.1: MapLibre + OpenFreeMap (keyless, $0) + in-repo custom pixel style.
 * Phase 2.2–2.3: RPG palette / patterns.
 * Phase 2.4: bright cozy daytime village (lime grass, beige roads, vivid water).
 * Leaflet OSM remains the hard fallback when MapLibre / tiles fail.
 */

/** Repo-hosted MapLibre style. Tiles/glyphs → OpenFreeMap; patterns via addImage. */
export const IEUM_MAPLIBRE_STYLE = {
  id: "ieum-pixel",
  /** Served from /public — no paid CDN style host. */
  url: "/map-styles/ieum-pixel.json",
  attribution:
    '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>',
  maxZoom: 18,
} as const;

/** Leaflet OSM fallback when MapLibre init / style / tiles fail. */
export const IEUM_LEAFLET_BASEMAP = {
  id: "osm",
  url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
  subdomains: "abc",
  maxZoom: 19,
} as const;

/**
 * Carto Dark Matter — NOT used (API key wall in Preview).
 * Kept as reference only.
 */
export const IEUM_LEAFLET_BASEMAP_CARTO_DARK_MATTER_UNAVAILABLE = {
  id: "carto-dark-matter",
  url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  note: "Preview showed API KEY REQUIRED — do not wire without a real Carto/account key",
} as const;
