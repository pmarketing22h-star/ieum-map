/**
 * Phase 7.3/7.4 — one-shot korea-poi id→coords(+name) index.
 * Memory join with ownSavedKeys / chest deep-links — never hits member_saves on pan/zoom.
 */

import { KOREA_POI_GEOJSON_URL } from "@/lib/map/features";

export interface PoiCoord {
  lat: number;
  lng: number;
}

export interface PoiRecord extends PoiCoord {
  name: string;
  kind: string;
}

type PoiCoordIndex = ReadonlyMap<string, PoiCoord>;
type PoiRecordIndex = ReadonlyMap<string, PoiRecord>;

let cache: PoiRecordIndex | null = null;
let inflight: Promise<PoiRecordIndex> | null = null;

function isFiniteCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

async function loadKoreaPoiRecordIndex(): Promise<PoiRecordIndex> {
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
          properties?: {
            id?: string;
            name?: string;
            nameKo?: string;
            kind?: string;
          };
          geometry?: { type?: string; coordinates?: unknown };
        }>;
      };
      const next = new Map<string, PoiRecord>();
      for (const feature of data.features ?? []) {
        const id =
          (typeof feature.id === "string" && feature.id) ||
          (typeof feature.properties?.id === "string" &&
            feature.properties.id) ||
          "";
        if (!id) continue;
        const coords = feature.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const lng = coords[0];
        const lat = coords[1];
        if (!isFiniteCoord(lat) || !isFiniteCoord(lng)) continue;
        const name =
          (typeof feature.properties?.nameKo === "string" &&
            feature.properties.nameKo.trim()) ||
          (typeof feature.properties?.name === "string" &&
            feature.properties.name.trim()) ||
          "";
        if (!name) continue;
        const kind =
          typeof feature.properties?.kind === "string" &&
          feature.properties.kind.trim()
            ? feature.properties.kind.trim()
            : "landmark";
        next.set(id, { lat, lng, name, kind });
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

/** Load once; safe to call from MapLibre mount / saved-keys effect. */
export async function loadKoreaPoiCoordIndex(): Promise<PoiCoordIndex> {
  const records = await loadKoreaPoiRecordIndex();
  // Compatible Map<string, PoiCoord> view (lat/lng only consumers).
  return records;
}

/** Full POI record (name/kind) for `/map?place=` deep-links. */
export async function loadKoreaPoiRecordIndexPublic(): Promise<PoiRecordIndex> {
  return loadKoreaPoiRecordIndex();
}

export async function lookupKoreaPoi(
  geojsonId: string,
): Promise<PoiRecord | null> {
  const id = geojsonId.trim();
  if (!id) return null;
  const records = await loadKoreaPoiRecordIndex();
  return records.get(id) ?? null;
}
