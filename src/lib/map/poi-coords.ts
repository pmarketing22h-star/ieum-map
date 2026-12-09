/**
 * Phase 7.3 — one-shot korea-poi id→coords index for place save hearts.
 * Memory join with ownSavedKeys only — never hits member_saves on pan/zoom.
 */

import { KOREA_POI_GEOJSON_URL } from "@/lib/map/features";

export interface PoiCoord {
  lat: number;
  lng: number;
}

type PoiCoordIndex = ReadonlyMap<string, PoiCoord>;

let cache: PoiCoordIndex | null = null;
let inflight: Promise<PoiCoordIndex> | null = null;

function isFiniteCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

/** Load once; safe to call from MapLibre mount / saved-keys effect. */
export async function loadKoreaPoiCoordIndex(): Promise<PoiCoordIndex> {
  if (cache) return cache;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const res = await fetch(KOREA_POI_GEOJSON_URL, { cache: "force-cache" });
      if (!res.ok) {
        cache = new Map();
        return cache;
      }
      const data = (await res.json()) as {
        features?: Array<{
          id?: string;
          properties?: { id?: string };
          geometry?: { type?: string; coordinates?: unknown };
        }>;
      };
      const next = new Map<string, PoiCoord>();
      for (const feature of data.features ?? []) {
        const id =
          (typeof feature.id === "string" && feature.id) ||
          (typeof feature.properties?.id === "string" && feature.properties.id) ||
          "";
        if (!id) continue;
        const coords = feature.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const lng = coords[0];
        const lat = coords[1];
        if (!isFiniteCoord(lat) || !isFiniteCoord(lng)) continue;
        next.set(id, { lat, lng });
      }
      cache = next;
      return next;
    } catch {
      cache = new Map();
      return cache;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}
