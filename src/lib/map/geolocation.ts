import type { GeoErrorCode, MapPick } from "./types";

export interface GeoSuccess {
  ok: true;
  position: MapPick;
  accuracy?: number;
}

export interface GeoFailure {
  ok: false;
  code: GeoErrorCode;
  message: string;
}

export type GeoResult = GeoSuccess | GeoFailure;

const GEO_MESSAGES: Record<GeoErrorCode, string> = {
  permission_denied:
    "위치 권한이 거부되었습니다. 브라우저 설정에서 허용해 주세요.",
  position_unavailable:
    "현재 위치를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  timeout: "현재 위치를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  unsupported: "이 환경에서는 위치 기능을 사용할 수 없습니다.",
  unknown: "현재 위치를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
};

export function geoErrorMessage(code: GeoErrorCode): string {
  return GEO_MESSAGES[code];
}

export function isGeolocationAvailable(): boolean {
  if (typeof window === "undefined") return false;
  if (!window.isSecureContext && location.hostname !== "localhost") {
    return false;
  }
  return typeof navigator !== "undefined" && "geolocation" in navigator;
}

function mapPositionError(error: GeolocationPositionError): GeoFailure {
  let code: GeoErrorCode = "unknown";
  if (error.code === error.PERMISSION_DENIED) code = "permission_denied";
  else if (error.code === error.POSITION_UNAVAILABLE) {
    code = "position_unavailable";
  } else if (error.code === error.TIMEOUT) code = "timeout";
  return { ok: false, code, message: geoErrorMessage(code) };
}

/** One-shot current position. Never throws — returns a normalized result. */
export function getCurrentUserPosition(
  options?: PositionOptions,
): Promise<GeoResult> {
  if (!isGeolocationAvailable()) {
    return Promise.resolve({
      ok: false,
      code: "unsupported",
      message: geoErrorMessage("unsupported"),
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          position: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          },
          accuracy:
            typeof pos.coords.accuracy === "number"
              ? pos.coords.accuracy
              : undefined,
        });
      },
      (error) => resolve(mapPositionError(error)),
      {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 30_000,
        ...options,
      },
    );
  });
}
