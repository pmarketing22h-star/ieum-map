"use client";

import { useState } from "react";
import type { EventFilterChip } from "@/lib/events/types";
import { requestMapZoom } from "@/lib/map/map-zoom-bus";
import type { GeoStatus, PlaceSearchResult } from "@/lib/map/types";
import { IeumAppNav } from "@/components/nav/IeumAppNav";
import { PlaceSearch } from "./PlaceSearch";

export type { EventFilterChip };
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
  /** Phase 4.1 TourAPI events */
  eventCount?: number;
  eventFilter?: EventFilterChip;
  onEventFilterChange?: (filter: EventFilterChip) => void;
  eventsLastUpdatedLabel?: string | null;
  eventsStale?: boolean;
  eventsConfigured?: boolean;
  /**
   * Phase 6.2 — "내 취향" purple-star toggle. Logged-in only; null for guests.
   * Default ON when provided. OFF hides purple stars only (rooms/events stay).
   */
  interestToggle?: { on: boolean; onChange: (next: boolean) => void } | null;
  /** Phase 7.3 — pink heart = saved (member session only). */
  showSavedLegend?: boolean;
}

const FILTERS: { id: EventFilterChip; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "festival", label: "축제" },
  { id: "concert", label: "음악" },
  { id: "theater", label: "공연" },
  { id: "exhibition", label: "전시" },
  { id: "other", label: "기타" },
  { id: "ongoing", label: "진행" },
  { id: "today", label: "오늘" },
  { id: "week", label: "이번주" },
];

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
  eventCount = 0,
  eventFilter = "all",
  onEventFilterChange,
  eventsLastUpdatedLabel = null,
  eventsStale = false,
  eventsConfigured = false,
  interestToggle = null,
  showSavedLegend = false,
}: MapChromeProps) {
  const [legendOpen, setLegendOpen] = useState(false);
  /** Phase 10.1 — culture filters default collapsed on mobile. */
  const [filtersOpen, setFiltersOpen] = useState(false);
  const locating = geoStatus === "locating";
  const locateLabel = locating
    ? "위치 확인 중…"
    : geoSupported
      ? "현재 위치"
      : "위치 미지원";

  const interestButton = interestToggle ? (
    <button
      type="button"
      className={
        interestToggle.on
          ? "map-chrome__interest is-on"
          : "map-chrome__interest"
      }
      aria-pressed={interestToggle.on}
      title={
        interestToggle.on ? "내 취향 별빛 끄기" : "내 취향 별빛 켜기"
      }
      onClick={() => interestToggle.onChange(!interestToggle.on)}
    >
      <span className="map-chrome__interest-star" aria-hidden>
        ✦
      </span>
      <span className="map-chrome__interest-label">내 취향</span>
      <span className="map-chrome__interest-label-short" aria-hidden>
        취향
      </span>
    </button>
  ) : null;

  const locateButton = (
    <button
      type="button"
      className="map-chrome__gps"
      onClick={onLocate}
      disabled={!geoSupported || locating}
      aria-busy={locating}
      aria-label={locateLabel}
      title={
        geoSupported
          ? "현재 위치로 이동"
          : "이 환경에서는 위치 기능을 사용할 수 없습니다."
      }
    >
      <span className="map-chrome__gps-dot" aria-hidden />
      <span className="map-chrome__gps-label">{locateLabel}</span>
    </button>
  );

  const createButton = (
    <button
      type="button"
      className="map-chrome__create"
      onClick={onCreateRoom}
      aria-label="방 만들기"
    >
      <span className="map-chrome__create-plus" aria-hidden>
        +
      </span>
      <span className="map-chrome__create-label">방 만들기</span>
    </button>
  );

  const filterChips =
    onEventFilterChange != null ? (
      <>
        {FILTERS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={
              eventFilter === chip.id
                ? "map-event-filters__chip is-active"
                : "map-event-filters__chip"
            }
            onClick={() => onEventFilterChange(chip.id)}
          >
            {chip.label}
          </button>
        ))}
        {eventsLastUpdatedLabel ? (
          <span className="map-event-filters__updated">
            {eventsLastUpdatedLabel}
            {eventsStale ? " · 지연" : ""}
          </span>
        ) : eventsConfigured === false ? (
          <span className="map-event-filters__updated">키 미설정</span>
        ) : null}
      </>
    ) : null;

  return (
    <>
      <IeumAppNav active="map" variant="overlay" />
      <header className="map-chrome map-chrome--with-nav">
        <div className="map-chrome__top">
          {/* Desktop (≥721): filters left of rail — always expanded */}
          {onEventFilterChange ? (
            <div
              className="map-event-filters map-event-filters--desktop"
              role="toolbar"
              aria-label="행사 필터"
            >
              <div className="map-event-filters__chips">{filterChips}</div>
            </div>
          ) : (
            <div className="map-chrome__top-spacer" aria-hidden />
          )}

          <div className="map-chrome__rail">
            <div className="map-chrome__actions">
              <span className="map-chrome__stat" hidden>
                {roomCount}개 방
                {eventsConfigured ? ` · 행사 ${eventCount}` : ""}
                {" · "}
                {providerLabel}
              </span>
              <span className="map-chrome__actions-desktop-interest">
                {interestButton}
              </span>
              <span className="map-chrome__actions-desktop">
                {locateButton}
                {createButton}
              </span>
            </div>

            <div className="map-chrome__search">
              <PlaceSearch
                onSelect={onSearchSelect}
                onClearHighlight={onSearchClear}
              />
            </div>

            {/* Mobile: 내 취향 + filter toggle on one row */}
            <div className="map-chrome__mobile-tools">
              {interestButton}
              {onEventFilterChange ? (
                <button
                  type="button"
                  className="map-event-filters__toggle"
                  aria-expanded={filtersOpen}
                  aria-controls="map-event-filters-mobile"
                  onClick={() => setFiltersOpen((open) => !open)}
                >
                  <span className="map-event-filters__toggle-title">필터</span>
                  <span className="map-event-filters__chevron" aria-hidden>
                    {filtersOpen ? "▾" : "▴"}
                  </span>
                </button>
              ) : null}
            </div>

            {onEventFilterChange ? (
              <div
                id="map-event-filters-mobile"
                className={
                  filtersOpen
                    ? "map-event-filters map-event-filters--mobile is-open"
                    : "map-event-filters map-event-filters--mobile is-collapsed"
                }
                role="toolbar"
                aria-label="행사 필터"
                hidden={!filtersOpen}
              >
                <div className="map-event-filters__chips">{filterChips}</div>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Phase 10.1.1 — one vertical group: create → locate → zoom ± */}
      <div className="map-fab-stack" aria-label="지도 빠른 실행">
        {createButton}
        {locateButton}
        <div className="map-fab-zoom" role="group" aria-label="지도 확대·축소">
          <button
            type="button"
            className="map-fab-zoom__btn map-fab-zoom__btn--in"
            aria-label="확대"
            onClick={() => requestMapZoom(1)}
          >
            +
          </button>
          <button
            type="button"
            className="map-fab-zoom__btn map-fab-zoom__btn--out"
            aria-label="축소"
            onClick={() => requestMapZoom(-1)}
          >
            −
          </button>
        </div>
      </div>

      <div className="map-chrome__hint" aria-hidden>
        <span>드래그로 이동</span>
        <span className="map-chrome__wave">〜</span>
        <span>스크롤로 확대</span>
      </div>

      <aside
        className={
          legendOpen ? "map-legend is-open" : "map-legend is-collapsed"
        }
        aria-label="맵 범례"
      >
        <button
          type="button"
          className="map-legend__toggle"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen((open) => !open)}
        >
          <span className="map-legend__title">범례</span>
          <span className="map-legend__chevron" aria-hidden>
            {legendOpen ? "▾" : "▴"}
          </span>
        </button>
        {legendOpen ? (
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
              <span className="map-legend__swatch map-legend__swatch--festival" aria-hidden />
              축제 · 행사
            </li>
            <li>
              <span className="map-legend__swatch map-legend__swatch--event-live" aria-hidden />
              진행중 행사
            </li>
            {interestToggle ? (
              <li>
                <span
                  className="map-legend__swatch map-legend__swatch--interest"
                  aria-hidden
                />
                내 취향 일치
              </li>
            ) : null}
            {showSavedLegend ? (
              <li>
                <span
                  className="map-legend__swatch map-legend__swatch--saved"
                  aria-hidden
                />
                저장한 장소·행사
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
        ) : null}
      </aside>
    </>
  );
}
