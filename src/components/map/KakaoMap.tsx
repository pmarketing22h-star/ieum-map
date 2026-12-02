"use client";

import { useEffect, useRef } from "react";
import { DEFAULT_ZOOM, SEOUL_CENTER } from "@/lib/rooms/sample-rooms";
import type { Room } from "@/lib/rooms/types";
import type { MapPick } from "@/lib/map/types";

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
}

interface KakaoMapProps {
  appKey: string;
  rooms: Room[];
  selectedId: string | null;
  onSelect: (room: Room) => void;
  pickMode?: boolean;
  draftPick?: MapPick | null;
  onPick?: (pick: MapPick) => void;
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
}: KakaoMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KakaoMapInstance | null>(null);
  const overlaysRef = useRef<{ setMap: (map: KakaoMapInstance | null) => void }[]>(
    [],
  );
  const draftOverlayRef = useRef<{
    setMap: (map: KakaoMapInstance | null) => void;
  } | null>(null);
  const onSelectRef = useRef(onSelect);
  const onPickRef = useRef(onPick);
  const pickModeRef = useRef(pickMode);
  onSelectRef.current = onSelect;
  onPickRef.current = onPick;
  pickModeRef.current = pickMode;

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      if (!containerRef.current) return;
      try {
        await loadKakaoSdk(appKey);
        if (cancelled || !containerRef.current || !window.kakao) return;

        const { maps } = window.kakao;
        const center = new maps.LatLng(SEOUL_CENTER.lat, SEOUL_CENTER.lng);
        const map = new maps.Map(containerRef.current, {
          center,
          level: Math.max(1, 14 - DEFAULT_ZOOM),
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
      const content = document.createElement("button");
      content.type = "button";
      content.className = `ieum-marker ieum-marker--kakao${
        selectedId === room.id ? " is-selected" : ""
      }`;
      content.innerHTML = `
        <div class="ieum-marker__pin">
          <span class="ieum-marker__glyph">◆</span>
          <div class="ieum-marker__label">
            <strong></strong>
            <span></span>
          </div>
        </div>
      `;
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
        yAnchor: 1,
        xAnchor: 0.12,
      });
      overlay.setMap(map);
      overlaysRef.current.push(overlay);
    });
  }, [rooms, selectedId]);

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
    });
    overlay.setMap(map);
    draftOverlayRef.current = overlay;
  }, [draftPick]);

  useEffect(() => {
    if (pickMode || !selectedId || !mapRef.current || !window.kakao) return;
    const room = rooms.find((r) => r.id === selectedId);
    if (!room) return;
    mapRef.current.panTo(new window.kakao.maps.LatLng(room.lat, room.lng));
  }, [rooms, selectedId, pickMode]);

  return (
    <div
      ref={containerRef}
      className="ieum-map-canvas ieum-map-canvas--kakao"
    />
  );
}
