"use client";

import { useEffect, useRef } from "react";
import type { EventMapItem } from "@/lib/events/collision";
import type { MapFocusRequest, MapPick } from "@/lib/map/types";
import type { MapView } from "@/lib/map/view-session";
import type { Room } from "@/lib/rooms/types";
import {
  buildClusterMarkerInnerHtml,
  buildEventMarkerInnerHtml,
  EVENT_MARKER_KAKAO_X_ANCHOR,
  EVENT_MARKER_KAKAO_Y_ANCHOR,
  eventMarkerClassName,
  eventSubLabel,
} from "./eventMarkerMarkup";
import {
  buildRoomMarkerInnerHtml,
  ROOM_MARKER_KAKAO_X_ANCHOR,
  ROOM_MARKER_KAKAO_Y_ANCHOR,
  roomMarkerClassName,
} from "./markerMarkup";

function zoomToKakaoLevel(zoom: number): number {
  return Math.max(1, Math.min(14, 14 - zoom));
}

function kakaoLevelToZoom(level: number): number {
  return Math.max(1, Math.min(20, 14 - level));
}

declare global {
  interface Window {
    kakao?: {
      maps: {
        load: (cb: () => void) => void;
        LatLng: new (lat: number, lng: number) => KakaoLatLng;
        Map: new (
          container: HTMLElement,
          options: { center: KakaoLatLng; level: number },
        ) => KakaoMapInstance;
        CustomOverlay: new (options: {
          position: KakaoLatLng;
          content: HTMLElement;
          yAnchor?: number;
          xAnchor?: number;
          clickable?: boolean;
          zIndex?: number;
        }) => { setMap: (map: KakaoMapInstance | null) => void };
        event: {
          addListener: (
            target: unknown,
            type: string,
            handler: (...args: unknown[]) => void,
          ) => void;
        };
      };
    };
  }
}

interface KakaoLatLng {
  getLat: () => number;
  getLng: () => number;
}

interface KakaoMapInstance {
  setCenter: (latlng: KakaoLatLng) => void;
  panTo: (latlng: KakaoLatLng) => void;
  getCenter: () => KakaoLatLng;
  getLevel: () => number;
  setLevel: (level: number) => void;
}

interface KakaoMapProps {
  appKey: string;
  rooms: Room[];
  selectedId: string | null;
  onSelect: (room: Room) => void;
  pickMode?: boolean;
  draftPick?: MapPick | null;
  onPick?: (pick: MapPick) => void;
  initialView: MapView;
  onViewChange?: (view: MapView) => void;
  userLocation?: MapPick | null;
  searchHighlight?: (MapPick & { label?: string }) | null;
  focusRequest?: MapFocusRequest | null;
  /** Phase 3 real presence counts — never mock occupantCount. */
  activeCounts?: Record<string, number>;
  /** Phase 4.2 layout items (events + clusters). */
  eventItems?: EventMapItem[];
  selectedEventId?: string | null;
  onEventItemClick?: (item: EventMapItem) => void;
  /** Phase 6.2 — room/event ids with interest match (toggle ON). */
  interestMatchedRoomIds?: ReadonlySet<string>;
  interestMatchedEventIds?: ReadonlySet<string>;
  /** Phase 7.3 — event canonical ids that are saved (tourapi:/seoul:). */
  savedEventIds?: ReadonlySet<string>;
}

function loadKakaoSdk(appKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject();
  if (window.kakao?.maps) {
    return new Promise((resolve) => window.kakao!.maps.load(() => resolve()));
  }

  const existing = document.getElementById("kakao-map-sdk");
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => {
        window.kakao?.maps.load(() => resolve());
      });
      existing.addEventListener("error", () => reject(new Error("Kakao SDK")));
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.id = "kakao-map-sdk";
    script.async = true;
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false`;
    script.onload = () => {
      window.kakao?.maps.load(() => resolve());
    };
    script.onerror = () => reject(new Error("Failed to load Kakao Maps SDK"));
    document.head.appendChild(script);
  });
}

export function KakaoMap({
  appKey,
  rooms,
  selectedId,
  onSelect,
  pickMode = false,
  draftPick = null,
  onPick,
  initialView,
  onViewChange,
  userLocation = null,
  searchHighlight = null,
  activeCounts = {},
  focusRequest = null,
  eventItems = [],
  selectedEventId = null,
  onEventItemClick,
  interestMatchedRoomIds,
  interestMatchedEventIds,
  savedEventIds,
}: KakaoMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KakaoMapInstance | null>(null);
  const overlaysRef = useRef<{ setMap: (map: KakaoMapInstance | null) => void }[]>(
    [],
  );
  const eventOverlaysRef = useRef<
    { setMap: (map: KakaoMapInstance | null) => void }[]
  >([]);
  const draftOverlayRef = useRef<{
    setMap: (map: KakaoMapInstance | null) => void;
  } | null>(null);
  const userOverlayRef = useRef<{
    setMap: (map: KakaoMapInstance | null) => void;
  } | null>(null);
  const searchOverlayRef = useRef<{
    setMap: (map: KakaoMapInstance | null) => void;
  } | null>(null);
  const onSelectRef = useRef(onSelect);
  const onEventItemClickRef = useRef(onEventItemClick);
  const onPickRef = useRef(onPick);
  const pickModeRef = useRef(pickMode);
  const onViewChangeRef = useRef(onViewChange);
  const bootViewRef = useRef(initialView);
  const skipFocusRef = useRef(true);
  const lastFocusIdRef = useRef<number | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onEventItemClickRef.current = onEventItemClick;
    onPickRef.current = onPick;
    pickModeRef.current = pickMode;
    onViewChangeRef.current = onViewChange;
  }, [onSelect, onEventItemClick, onPick, pickMode, onViewChange]);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      if (!containerRef.current) return;
      try {
        await loadKakaoSdk(appKey);
        if (cancelled || !containerRef.current || !window.kakao) return;

        const { maps } = window.kakao;
        const boot = bootViewRef.current;
        const center = new maps.LatLng(boot.lat, boot.lng);
        const map = new maps.Map(containerRef.current, {
          center,
          level: zoomToKakaoLevel(boot.zoom),
        });
        mapRef.current = map;

        maps.event.addListener(map, "click", (mouseEvent: unknown) => {
          if (!pickModeRef.current || !onPickRef.current) return;
          const event = mouseEvent as { latLng: KakaoLatLng };
          onPickRef.current({
            lat: event.latLng.getLat(),
            lng: event.latLng.getLng(),
          });
        });

        const publishView = () => {
          if (!onViewChangeRef.current || !mapRef.current) return;
          const c = mapRef.current.getCenter();
          onViewChangeRef.current({
            lat: c.getLat(),
            lng: c.getLng(),
            zoom: kakaoLevelToZoom(mapRef.current.getLevel()),
          });
        };
        maps.event.addListener(map, "idle", publishView);
      } catch (error) {
        console.error(error);
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [appKey]);

  useEffect(() => {
    containerRef.current?.classList.toggle("is-pick-mode", pickMode);
  }, [pickMode]);

  useEffect(() => {
    if (!mapRef.current || !window.kakao) return;
    const { maps } = window.kakao;
    const map = mapRef.current;

    overlaysRef.current.forEach((overlay) => overlay.setMap(null));
    overlaysRef.current = [];

    rooms.forEach((room) => {
      const live = activeCounts[room.id] ?? 0;
      const active = live >= 1;
      const interestMatch = interestMatchedRoomIds?.has(room.id) ?? false;
      const content = document.createElement("button");
      content.type = "button";
      content.className = roomMarkerClassName({
        kakao: true,
        selected: selectedId === room.id,
        active,
        interestMatch,
      });
      content.innerHTML = buildRoomMarkerInnerHtml("", "", {
        occupantBadge: active ? live : undefined,
        interestMatch,
      });
      content.querySelector("strong")!.textContent = room.name;
      content.querySelector(".ieum-marker__label span")!.textContent =
        room.topic;
      content.addEventListener("click", (event) => {
        event.stopPropagation();
        if (pickModeRef.current) {
          onPickRef.current?.({ lat: room.lat, lng: room.lng });
          return;
        }
        onSelectRef.current(room);
      });

      const overlay = new maps.CustomOverlay({
        position: new maps.LatLng(room.lat, room.lng),
        content,
        yAnchor: ROOM_MARKER_KAKAO_Y_ANCHOR,
        xAnchor: ROOM_MARKER_KAKAO_X_ANCHOR,
        zIndex: selectedId === room.id ? 20 : 1,
      });
      overlay.setMap(map);
      overlaysRef.current.push(overlay);
    });
  }, [rooms, selectedId, activeCounts, interestMatchedRoomIds]);

  useEffect(() => {
    if (!mapRef.current || !window.kakao) return;
    const { maps } = window.kakao;
    const map = mapRef.current;

    eventOverlaysRef.current.forEach((overlay) => overlay.setMap(null));
    eventOverlaysRef.current = [];

    for (const item of eventItems) {
      const content = document.createElement("button");
      content.type = "button";

      if (item.kind === "cluster") {
        content.className =
          "ieum-event-marker ieum-event-marker--kakao ieum-event-marker--cluster";
        content.innerHTML = buildClusterMarkerInnerHtml(item.count);
        content.addEventListener("click", (event) => {
          event.stopPropagation();
          if (pickModeRef.current) {
            onPickRef.current?.({ lat: item.lat, lng: item.lng });
            return;
          }
          onEventItemClickRef.current?.(item);
        });
        const overlay = new maps.CustomOverlay({
          position: new maps.LatLng(item.lat, item.lng),
          content,
          yAnchor: 0.5,
          xAnchor: 0.5,
          zIndex: 5,
        });
        overlay.setMap(map);
        eventOverlaysRef.current.push(overlay);
        continue;
      }

      const selected = selectedEventId === item.event.id;
      const interestMatch =
        interestMatchedEventIds?.has(item.event.id) ?? false;
      const saved =
        item.stack.some((ev) => savedEventIds?.has(ev.id) ?? false) ||
        (savedEventIds?.has(item.event.id) ?? false);
      content.className = eventMarkerClassName({
        kakao: true,
        selected,
        calendarState: item.event.calendarState,
        stackCount: item.stack.length,
        zoom: mapRef.current
          ? kakaoLevelToZoom(mapRef.current.getLevel())
          : initialView.zoom,
        interestMatch,
        saved,
      });
      content.innerHTML = buildEventMarkerInnerHtml("", "", item.event, {
        stackCount: item.stack.length,
        interestMatch,
        saved,
      });
      content.querySelector("strong")!.textContent = item.event.title;
      content.querySelector(".ieum-event-marker__label span")!.textContent =
        eventSubLabel(item.event);
      content.addEventListener("click", (event) => {
        event.stopPropagation();
        if (pickModeRef.current) {
          onPickRef.current?.({ lat: item.lat, lng: item.lng });
          return;
        }
        onEventItemClickRef.current?.(item);
      });

      const overlay = new maps.CustomOverlay({
        position: new maps.LatLng(item.lat, item.lng),
        content,
        yAnchor: EVENT_MARKER_KAKAO_Y_ANCHOR,
        xAnchor: EVENT_MARKER_KAKAO_X_ANCHOR,
        zIndex: selected ? 18 : 6,
      });
      overlay.setMap(map);
      eventOverlaysRef.current.push(overlay);
    }
  }, [
    eventItems,
    selectedEventId,
    interestMatchedEventIds,
    savedEventIds,
    initialView.zoom,
  ]);

  useEffect(() => {
    if (!mapRef.current || !window.kakao) return;
    const { maps } = window.kakao;
    const map = mapRef.current;

    draftOverlayRef.current?.setMap(null);
    draftOverlayRef.current = null;

    if (!draftPick) return;

    const content = document.createElement("div");
    content.className = "ieum-marker ieum-marker--kakao ieum-marker--draft";
    content.innerHTML = `
      <div class="ieum-marker__pin ieum-marker__pin--draft">
        <span class="ieum-marker__glyph">＋</span>
        <div class="ieum-marker__label">
          <strong>새 방 위치</strong>
          <span>지도를 다시 탭하면 이동</span>
        </div>
      </div>
    `;

    const overlay = new maps.CustomOverlay({
      position: new maps.LatLng(draftPick.lat, draftPick.lng),
      content,
      yAnchor: 1,
      xAnchor: 0.12,
      clickable: false,
      zIndex: 10,
    });
    overlay.setMap(map);
    draftOverlayRef.current = overlay;
  }, [draftPick]);

  useEffect(() => {
    if (!mapRef.current || !window.kakao) return;
    const { maps } = window.kakao;
    const map = mapRef.current;

    userOverlayRef.current?.setMap(null);
    userOverlayRef.current = null;

    if (!userLocation) return;

    const content = document.createElement("div");
    content.className = "ieum-marker ieum-marker--kakao ieum-marker--user";
    content.innerHTML = `
      <div class="ieum-user-loc" aria-hidden="true">
        <span class="ieum-user-loc__pulse"></span>
        <span class="ieum-user-loc__dot"></span>
      </div>
    `;

    const overlay = new maps.CustomOverlay({
      position: new maps.LatLng(userLocation.lat, userLocation.lng),
      content,
      yAnchor: 0.5,
      xAnchor: 0.5,
      clickable: false,
      zIndex: 20,
    });
    overlay.setMap(map);
    userOverlayRef.current = overlay;
  }, [userLocation]);

  useEffect(() => {
    if (!mapRef.current || !window.kakao) return;
    const { maps } = window.kakao;
    const map = mapRef.current;

    searchOverlayRef.current?.setMap(null);
    searchOverlayRef.current = null;

    if (!searchHighlight) return;

    const content = document.createElement("div");
    content.className = "ieum-marker ieum-marker--kakao ieum-marker--search";
    content.innerHTML = `
      <div class="ieum-marker__pin ieum-marker__pin--search">
        <span class="ieum-marker__glyph">◎</span>
        <div class="ieum-marker__label">
          <strong></strong>
          <span>검색 결과</span>
        </div>
      </div>
    `;
    content.querySelector("strong")!.textContent =
      searchHighlight.label?.trim() || "검색 결과";

    const overlay = new maps.CustomOverlay({
      position: new maps.LatLng(searchHighlight.lat, searchHighlight.lng),
      content,
      yAnchor: 1,
      xAnchor: 0.12,
      clickable: false,
      zIndex: 15,
    });
    overlay.setMap(map);
    searchOverlayRef.current = overlay;
  }, [searchHighlight]);

  useEffect(() => {
    if (pickMode || !selectedId || !mapRef.current || !window.kakao) return;
    // Skip first selection after restore so camera stays where the user left it.
    if (skipFocusRef.current) {
      skipFocusRef.current = false;
      return;
    }
    const room = rooms.find((r) => r.id === selectedId);
    if (!room) return;
    mapRef.current.panTo(new window.kakao.maps.LatLng(room.lat, room.lng));
  }, [rooms, selectedId, pickMode]);

  useEffect(() => {
    if (!focusRequest || !mapRef.current || !window.kakao) return;
    if (lastFocusIdRef.current === focusRequest.id) return;
    lastFocusIdRef.current = focusRequest.id;
    const { lat, lng } = focusRequest.target;
    const latlng = new window.kakao.maps.LatLng(lat, lng);
    if (typeof focusRequest.zoom === "number") {
      mapRef.current.setLevel(zoomToKakaoLevel(focusRequest.zoom));
    }
    mapRef.current.panTo(latlng);
  }, [focusRequest]);

  return (
    <div
      ref={containerRef}
      className="ieum-map-canvas ieum-map-canvas--kakao"
    />
  );
}
