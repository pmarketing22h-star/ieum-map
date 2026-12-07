/**
 * Leaflet basemap config for IEUM Phase 2.
 *
 * Preview deploy showed Carto Dark Matter CDN tiles as "API KEY REQUIRED"
 * (public no-key assumption failed in real traffic). Reverted to OSM —
 * same TileLayer as Phase 1 / pre-Phase2.
 *
 * True Korea pixel tiles / paid styled basemaps need hosting or vendor keys —
 * document cost/how-to in store docs only; do not invent env vars.
 */

export const IEUM_LEAFLET_BASEMAP = {
  id: "osm",
  url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
  subdomains: "abc",
  maxZoom: 19,
} as const;

/**
 * Carto Dark Matter — NOT used in Preview (API key wall).
 * Kept as reference for a future key-backed or self-hosted style.
 */
export const IEUM_LEAFLET_BASEMAP_CARTO_DARK_MATTER_UNAVAILABLE = {
  id: "carto-dark-matter",
  url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  note: "Preview showed API KEY REQUIRED — do not wire without a real Carto/account key",
} as const;
