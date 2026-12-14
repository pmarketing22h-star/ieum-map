export type MapProvider = "kakao" | "maplibre" | "leaflet";

/**
 * Kakao when app key present; otherwise MapLibre (free OpenFreeMap pixel style).
 * Leaflet is not chosen here — SeoulMap falls back to it if MapLibre fails.
 */
export function resolveMapProvider(): MapProvider {
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY?.trim();
  return key ? "kakao" : "maplibre";
}

export function getKakaoAppKey(): string | undefined {
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY?.trim();
  return key || undefined;
}
