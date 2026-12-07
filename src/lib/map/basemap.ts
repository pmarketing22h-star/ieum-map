/**
 * Leaflet basemap config for IEUM Phase 2.
 * Carto Dark Matter: styled OSM raster, no app API key.
 * Attribution required: © OpenStreetMap contributors © CARTO.
 *
 * True Korea pixel tiles / MapLibre commercial styles need hosting or keys —
 * do not invent env vars; swap URL here when infra exists.
 */

export const IEUM_LEAFLET_BASEMAP = {
  id: "carto-dark-matter",
  /** Dark navy roads/water/labels — Han River & major places remain readable. */
  url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  subdomains: "abcd",
  maxZoom: 20,
} as const;

/** Documented fallback only — OSMF tile policy is hostile to app traffic. */
export const IEUM_LEAFLET_BASEMAP_OSM_FALLBACK = {
  id: "osm",
  url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
} as const;
