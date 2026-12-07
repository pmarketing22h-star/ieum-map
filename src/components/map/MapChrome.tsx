"use client";

import type { GeoStatus, PlaceSearchResult } from "@/lib/map/types";
import { PlaceSearch } from "./PlaceSearch";

interface MapChromeProps {
  providerLabel: string;
  roomCount: number;
  onCreateRoom: () => void;
  onLocate: () => void;
  geoStatus: GeoStatus;
  geoSupported: boolean;
  onSearchSelect: (result: PlaceSearchResult) => void;
  onSearchClear?: () => void;
  /** Phase 3 — only when map active-presence hub is live. */
  showActiveLegend?: boolean;
}

export function MapChrome({
  providerLabel,
  roomCount,
  onCreateRoom,
  onLocate,
  geoStatus,
  geoSupported,
  onSearchSelect,
  onSearchClear,
  showActiveLegend = false,
}: MapChromeProps) {
  const locating = geoStatus === "locating";
  const locateLabel = locating
    ? "위치 확인 중…"
    : geoSupported
      ? "현재 위치"
      : "위치 미지원";

  return (
    <>
      <header className="map-chrome">
        <div className="map-chrome__brand">
          <span className="map-chrome__mark" aria-hidden>
            ▣
          </span>
          <div>
            <p className="map-chrome__title">IEUM MAP</p>
            <p className="map-chrome__tag">Seoul · PIXEL / WAVE</p>
          </div>
        </div>

        <div className="map-chrome__actions">
          <span className="map-chrome__stat">
            {roomCount}개 방 · {providerLabel}
          </span>
          <button
            type="button"
            className="map-chrome__gps"
            onClick={onLocate}
            disabled={!geoSupported || locating}
            aria-busy={locating}
            title={
              geoSupported
                ? "현재 위치로 이동"
                : "이 환경에서는 위치 기능을 사용할 수 없습니다."
            }
          >
            <span className="map-chrome__gps-dot" aria-hidden />
            {locateLabel}
          </button>
          <button
            type="button"
            className="map-chrome__create"
            onClick={onCreateRoom}
          >
            + 방 만들기
          </button>
        </div>
      </header>

      <div className="map-chrome__search">
        <PlaceSearch
          onSelect={onSearchSelect}
          onClearHighlight={onSearchClear}
        />
      </div>

      <div className="map-chrome__hint" aria-hidden>
        <span>드래그로 이동</span>
        <span className="map-chrome__wave">〜</span>
        <span>스크롤로 확대</span>
      </div>

      <aside className="map-legend" aria-label="맵 범례">
        <p className="map-legend__title">범례</p>
        <ul className="map-legend__list">
          <li>
            <span className="map-legend__swatch map-legend__swatch--room" aria-hidden />
            채팅 방
          </li>
          <li>
            <span className="map-legend__swatch map-legend__swatch--selected" aria-hidden />
            선택된 방
          </li>
          {showActiveLegend ? (
            <li>
              <span
                className="map-legend__swatch map-legend__swatch--active"
                aria-hidden
              />
              활성 채팅방
            </li>
          ) : null}
          <li>
            <span className="map-legend__swatch map-legend__swatch--landmark" aria-hidden />
            랜드마크
          </li>
          <li>
            <span className="map-legend__swatch map-legend__swatch--rail" aria-hidden />
            기차역
          </li>
          <li>
            <span className="map-legend__swatch map-legend__swatch--metro" aria-hidden />
            지하철
          </li>
          <li>
            <span className="map-legend__swatch map-legend__swatch--airport" aria-hidden />
            공항
          </li>
          <li>
            <span className="map-legend__swatch map-legend__swatch--park" aria-hidden />
            공원 · 나무
          </li>
        </ul>
      </aside>
    </>
  );
}
