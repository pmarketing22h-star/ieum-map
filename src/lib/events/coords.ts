/** Korea WGS84 sanity bounds — reject ocean/garbage TourAPI rows. */
const KOREA_LAT_MIN = 33.0;
const KOREA_LAT_MAX = 43.2;
const KOREA_LNG_MIN = 124.0;
const KOREA_LNG_MAX = 132.5;

export function parseCoord(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number.parseFloat(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  return n;
}

/** TourAPI: mapy = lat, mapx = lng. */
export function validateKoreaCoords(
  latRaw: string | number | null | undefined,
  lngRaw: string | number | null | undefined,
): { lat: number; lng: number } | null {
  const lat = parseCoord(latRaw);
  const lng = parseCoord(lngRaw);
  if (lat === null || lng === null) return null;
  if (lat < KOREA_LAT_MIN || lat > KOREA_LAT_MAX) return null;
  if (lng < KOREA_LNG_MIN || lng > KOREA_LNG_MAX) return null;
  // Reject (0,0) and swapped nonsense near equator.
  if (Math.abs(lat) < 1 && Math.abs(lng) < 1) return null;
  return { lat, lng };
}
