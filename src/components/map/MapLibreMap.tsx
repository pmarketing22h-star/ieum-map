"use client";

import { useEffect, useRef } from "react";
import maplibregl, { type Map as MapLibreMapInstance } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { IEUM_MAPLIBRE_STYLE } from "@/lib/map/basemap";
import {
  IEUM_PIXEL_IMAGE_IDS,
  registerIeumPixelImages,
} from "@/lib/map/pixel-sprites";
import type { MapFocusRequest, MapPick } from "@/lib/map/types";
import { readMapViewSession, type MapView } from "@/lib/map/view-session";
import type { Room } from "@/lib/rooms/types";
import {
  buildRoomMarkerInnerHtml,
  ROOM_MARKER_ICON_ANCHOR,
  roomMarkerClassName,
} from "./markerMarkup";

/** Apply canvas patterns + sparse tree symbols after style + images are ready. */
function applyIeumPixelWorld(map: MapLibreMapInstance) {
  registerIeumPixelImages(map);

  const patternLayers: Array<{ layerId: string; imageId: string }> = [
    { layerId: "water", imageId: IEUM_PIXEL_IMAGE_IDS.waterWave },
    { layerId: "landuse_park", imageId: IEUM_PIXEL_IMAGE_IDS.parkGrass },
    { layerId: "landcover_wood", imageId: IEUM_PIXEL_IMAGE_IDS.woodPixel },
    // Pixel-ish building fill (still driven purely by OFM building polygons).
    { layerId: "building", imageId: IEUM_PIXEL_IMAGE_IDS.buildingBrick },
    { layerId: "building_roof", imageId: IEUM_PIXEL_IMAGE_IDS.buildingBrick },
  ];

  for (const { layerId, imageId } of patternLayers) {
    if (!map.getLayer(layerId)) continue;
    try {
      map.setPaintProperty(layerId, "fill-pattern", imageId);
    } catch {
      // Keep solid fill-color fallback from style JSON.
    }
  }

  // Sparse mountain/park trees — OMT mountain_peak only (no mass GeoJSON).
  if (!map.getLayer("ieum-pixel-trees") && map.getSource("openmaptiles")) {
    map.addLayer({
      id: "ieum-pixel-trees",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "mountain_peak",
      minzoom: 9,
      maxzoom: 14,
      layout: {
        "icon-image": IEUM_PIXEL_IMAGE_IDS.tree,
        "icon-size": [
          "step",
          ["zoom"],
          0.55,
          10,
          0.7,
          12,
          0.85,
        ],
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 28,
        "symbol-sort-key": [
          "-",
          0,
          ["coalesce", ["to-number", ["get", "ele"]], 0],
        ],
        "text-field": [
          "step",
          ["zoom"],
          "",
          12,
          ["coalesce", ["get", "name:ko"], ["get", "name"], ""],
        ],
        "text-font": ["Noto Sans Regular"],
        "text-size": 10,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 14,
      },
      paint: {
        "text-color": "#f0ebe0",
        "text-halo-color": "#1a2433",
        "text-halo-width": 1.2,
        "icon-opacity": 0.92,
      },
    });
  }
}

export type { MapPick };

interface MapLibreMapProps {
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
  /** Fired once when MapLibre or its style/tiles cannot start — parent falls back to Leaflet. */
  onEngineFailure?: (reason: string) => void;
}

type OverlayKind = "room" | "draft" | "user" | "search";

interface OverlayHandle {
  kind: OverlayKind;
  id: string;
  marker: maplibregl.Marker;
  /** MapLibre-managed root (do not set CSS transform here). */
  element: HTMLDivElement;
  /** Visual marker node (offset + markup). */
  inner: HTMLDivElement;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function applyZoomTier(container: HTMLElement, zoom: number) {
  const tiers = ["ieum-map--z-far", "ieum-map--z-mid", "ieum-map--z-near"] as const;
  const next =
    zoom <= 10 ? "ieum-map--z-far" : zoom <= 12 ? "ieum-map--z-mid" : "ieum-map--z-near";
  for (const tier of tiers) {
    container.classList.toggle(tier, tier === next);
  }
}

function createMarkerNodes(
  className: string,
  html: string,
): { root: HTMLDivElement; inner: HTMLDivElement } {
  // MapLibre owns transform on `root`; keep anchor offset on `inner`.
  const root = document.createElement("div");
  root.className = "ieum-maplibre-marker";
  const inner = document.createElement("div");
  inner.className = className;
  inner.innerHTML = html;
  inner.style.width = "max-content";
  inner.style.transform = `translate(${-ROOM_MARKER_ICON_ANCHOR[0]}px, ${-ROOM_MARKER_ICON_ANCHOR[1]}px)`;
  root.appendChild(inner);
  return { root, inner };
}

function placeMarker(
  map: MapLibreMapInstance,
  element: HTMLDivElement,
  lat: number,
  lng: number,
): maplibregl.Marker {
  return new maplibregl.Marker({
    element,
    anchor: "top-left",
    pitchAlignment: "viewport",
    rotationAlignment: "viewport",
  })
    .setLngLat([lng, lat])
    .addTo(map);
}

export function MapLibreMap({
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
  focusRequest = null,
  onEngineFailure,
}: MapLibreMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMapInstance | null>(null);
  const overlaysRef = useRef<Map<string, OverlayHandle>>(new Map());
  const failedRef = useRef(false);
  const pickModeRef = useRef(pickMode);
  const onPickRef = useRef(onPick);
  const onSelectRef = useRef(onSelect);
  const onViewChangeRef = useRef(onViewChange);
  const onEngineFailureRef = useRef(onEngineFailure);
  const roomsRef = useRef(rooms);
  const selectedIdRef = useRef(selectedId);
  const prevSelectedRef = useRef<string | null | undefined>(undefined);
  const lastFocusIdRef = useRef<number | null>(null);

  pickModeRef.current = pickMode;
  onPickRef.current = onPick;
  onSelectRef.current = onSelect;
  onViewChangeRef.current = onViewChange;
  onEngineFailureRef.current = onEngineFailure;
  roomsRef.current = rooms;
  selectedIdRef.current = selectedId;

  function fail(reason: string) {
    if (failedRef.current) return;
    failedRef.current = true;
    onEngineFailureRef.current?.(reason);
  }

  // Mount MapLibre once.
  useEffect(() => {
    const node = containerRef.current;
    if (!node || mapRef.current) return;

    let cancelled = false;
    const boot = readMapViewSession()?.view ?? initialView;

    let map: MapLibreMapInstance;
    try {
      map = new maplibregl.Map({
        container: node,
        style: IEUM_MAPLIBRE_STYLE.url,
        center: [boot.lng, boot.lat],
        zoom: boot.zoom,
        maxZoom: IEUM_MAPLIBRE_STYLE.maxZoom,
        attributionControl: {
          compact: true,
          customAttribution: IEUM_MAPLIBRE_STYLE.attribution,
        },
        // Keep gestures close to Leaflet defaults.
        pitchWithRotate: false,
        dragRotate: false,
      });
    } catch (err) {
      fail(err instanceof Error ? err.message : "MapLibre constructor failed");
      return;
    }

    mapRef.current = map;
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right",
    );

    const onError = (event: { error?: Error | { message?: string } }) => {
      const message =
        event?.error instanceof Error
          ? event.error.message
          : event?.error?.message || "MapLibre error";
      // Style / source failures should fall back; ignore transient tile 404 noise after load.
      if (!map.isStyleLoaded()) {
        fail(message);
      }
    };

    map.on("error", onError);

    const onStyleReady = () => {
      if (cancelled || failedRef.current) return;
      try {
        applyIeumPixelWorld(map);
      } catch (err) {
        // Patterns are enhancement-only; do not fall back to Leaflet for sprite misses.
        console.warn("[ieum-map] pixel world patterns skipped:", err);
      }
    };

    map.on("load", () => {
      if (cancelled) return;
      onStyleReady();
      applyZoomTier(node, map.getZoom());
      map.resize();
    });
    // styleimagemissing: ignore — we register images before setPaintProperty.

    map.on("moveend", () => {
      const center = map.getCenter();
      onViewChangeRef.current?.({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
      });
    });
    map.on("zoomend", () => {
      applyZoomTier(node, map.getZoom());
      const center = map.getCenter();
      onViewChangeRef.current?.({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
      });
    });

    map.on("click", (event) => {
      if (!pickModeRef.current || !onPickRef.current) return;
      onPickRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });

    // Hard timeout if style never loads (CDN outage) → Leaflet fallback.
    const styleTimer = window.setTimeout(() => {
      if (!map.isStyleLoaded()) {
        fail("MapLibre style load timeout");
      }
    }, 12000);

    const onResize = () => map.resize();
    window.addEventListener("resize", onResize);
    const resizeTimer = window.setTimeout(() => map.resize(), 50);

    return () => {
      cancelled = true;
      window.clearTimeout(styleTimer);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      for (const handle of overlaysRef.current.values()) {
        handle.marker.remove();
      }
      overlaysRef.current.clear();
      map.off("error", onError);
      map.remove();
      mapRef.current = null;
    };
    // Mount once for this canvas lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pick-mode cursor.
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    node.classList.toggle("is-pick-mode", pickMode);
    return () => {
      node.classList.remove("is-pick-mode");
    };
  }, [pickMode]);

  // Sync overlays (rooms / draft / GPS / search).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || failedRef.current) return;

    const nextIds = new Set<string>();

    const upsert = (
      key: string,
      kind: OverlayKind,
      lat: number,
      lng: number,
      className: string,
      html: string,
      onClick?: () => void,
    ) => {
      nextIds.add(key);
      const existing = overlaysRef.current.get(key);
      if (existing) {
        existing.marker.setLngLat([lng, lat]);
        if (existing.inner.className !== className) {
          existing.inner.className = className;
        }
        if (existing.inner.innerHTML !== html) {
          existing.inner.innerHTML = html;
        }
        existing.inner.style.cursor = onClick ? "pointer" : "default";
        existing.inner.onclick = onClick
          ? (event) => {
              event.stopPropagation();
              onClick();
            }
          : null;
        return;
      }
      const { root, inner } = createMarkerNodes(className, html);
      inner.style.cursor = onClick ? "pointer" : "default";
      if (onClick) {
        inner.onclick = (event) => {
          event.stopPropagation();
          onClick();
        };
      }
      const marker = placeMarker(map, root, lat, lng);
      overlaysRef.current.set(key, { kind, id: key, marker, element: root, inner });
    };

    for (const room of rooms) {
      const selected = selectedId === room.id;
      upsert(
        `room:${room.id}`,
        "room",
        room.lat,
        room.lng,
        roomMarkerClassName({ selected }),
        buildRoomMarkerInnerHtml(escapeHtml(room.name), escapeHtml(room.topic)),
        () => {
          if (pickModeRef.current) {
            onPickRef.current?.({ lat: room.lat, lng: room.lng });
            return;
          }
          onSelectRef.current(room);
        },
      );
      const handle = overlaysRef.current.get(`room:${room.id}`);
      if (handle) {
        handle.inner.style.opacity =
          selectedId && selectedId !== room.id ? "0.88" : "1";
        handle.element.style.zIndex = selected ? "200" : "1";
      }
    }

    if (draftPick) {
      upsert(
        "draft",
        "draft",
        draftPick.lat,
        draftPick.lng,
        "ieum-marker ieum-marker--draft",
        `
      <div class="ieum-marker__pin ieum-marker__pin--draft">
        <span class="ieum-marker__glyph">＋</span>
        <div class="ieum-marker__label">
          <strong>새 방 위치</strong>
          <span>지도를 다시 탭하면 이동</span>
        </div>
      </div>
    `,
      );
    }

    if (userLocation) {
      upsert(
        "user",
        "user",
        userLocation.lat,
        userLocation.lng,
        "ieum-marker ieum-marker--user",
        `
      <div class="ieum-user-loc" aria-hidden="true">
        <span class="ieum-user-loc__pulse"></span>
        <span class="ieum-user-loc__dot"></span>
      </div>
    `,
      );
      const handle = overlaysRef.current.get("user");
      if (handle) handle.element.style.zIndex = "400";
    }

    if (searchHighlight) {
      const label = escapeHtml(searchHighlight.label?.trim() || "검색 결과");
      upsert(
        "search",
        "search",
        searchHighlight.lat,
        searchHighlight.lng,
        "ieum-marker ieum-marker--search",
        `
      <div class="ieum-marker__pin ieum-marker__pin--search">
        <span class="ieum-marker__glyph">◎</span>
        <div class="ieum-marker__label">
          <strong>${label}</strong>
          <span>검색 결과</span>
        </div>
      </div>
    `,
      );
      const handle = overlaysRef.current.get("search");
      if (handle) handle.element.style.zIndex = "350";
    }

    for (const [key, handle] of overlaysRef.current) {
      if (!nextIds.has(key)) {
        handle.marker.remove();
        overlaysRef.current.delete(key);
      }
    }
  }, [rooms, selectedId, draftPick, userLocation, searchHighlight]);

  // Pan to newly selected room (skip first paint — restore camera).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pickMode) return;
    if (prevSelectedRef.current === undefined) {
      prevSelectedRef.current = selectedId;
      return;
    }
    if (prevSelectedRef.current === selectedId) return;
    prevSelectedRef.current = selectedId;
    if (!selectedId) return;
    const room = roomsRef.current.find((item) => item.id === selectedId);
    if (!room) return;
    map.panTo([room.lng, room.lat], { duration: 450 });
  }, [selectedId, pickMode]);

  // External GPS / search focus.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusRequest) return;
    if (lastFocusIdRef.current === focusRequest.id) return;
    lastFocusIdRef.current = focusRequest.id;
    const { lat, lng } = focusRequest.target;
    if (typeof focusRequest.zoom === "number") {
      map.flyTo({
        center: [lng, lat],
        zoom: focusRequest.zoom,
        duration: 600,
      });
    } else {
      map.panTo([lng, lat], { duration: 450 });
    }
  }, [focusRequest]);

  return (
    <div
      ref={containerRef}
      className="ieum-map-canvas ieum-map-canvas--maplibre"
      data-map-engine="maplibre"
    />
  );
}
