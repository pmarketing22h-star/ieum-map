export type MapProvider = "kakao" | "leaflet";

export function resolveMapProvider(): MapProvider {
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY?.trim();
  return key ? "kakao" : "leaflet";
}

export function getKakaoAppKey(): string | undefined {
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY?.trim();
  return key || undefined;
}
