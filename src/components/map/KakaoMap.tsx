"use client";

import { useEffect, useRef } from "react";
import { DEFAULT_ZOOM, SEOUL_CENTER } from "@/lib/rooms/sample-rooms";
import type { Room } from "@/lib/rooms/types";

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
            handler: () => void,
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
}: KakaoMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KakaoMapInstance | null>(null);
  const overlaysRef = useRef<{ setMap: (map: KakaoMapInstance | null) => void }[]>(
    [],
  );
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      if (!containerRef.current) return;
      try {
        await loadKakaoSdk(appKey);
        if (cancelled || !containerRef.current || !window.kakao) return;

        const { maps } = window.kakao;
        const center = new maps.LatLng(SEOUL_CENTER.lat, SEOUL_CENTER.lng);
        // Kakao level ≈ inverse of Leaflet zoom; 5–6 is city-scale Seoul.
        const map = new maps.Map(containerRef.current, {
          center,
          level: Math.max(1, 14 - DEFAULT_ZOOM),
        });
        mapRef.current = map;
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
    if (!selectedId || !mapRef.current || !window.kakao) return;
    const room = rooms.find((r) => r.id === selectedId);
    if (!room) return;
    mapRef.current.panTo(
      new window.kakao.maps.LatLng(room.lat, room.lng),
    );
  }, [rooms, selectedId]);

  return <div ref={containerRef} className="ieum-map-canvas ieum-map-canvas--kakao" />;
}
