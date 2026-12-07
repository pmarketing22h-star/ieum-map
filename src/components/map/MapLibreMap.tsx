"use client";

import { useEffect, useRef } from "react";
import maplibregl, { type Map as MapLibreMapInstance } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { IEUM_MAPLIBRE_STYLE } from "@/lib/map/basemap";
import { KOREA_POI_GEOJSON_URL } from "@/lib/map/features";
import {
  IEUM_PIXEL_IMAGE_IDS,
  registerIeumPixelImages,
} from "@/lib/map/pixel-sprites";
import { registerIeumPoiSprites } from "@/lib/map/poi-sprites";
import type { MapFocusRequest, MapPick } from "@/lib/map/types";
import { readMapViewSession, type MapView } from "@/lib/map/view-session";
import type { Room } from "@/lib/rooms/types";
import {
  buildRoomMarkerInnerHtml,
  ROOM_MARKER_ICON_ANCHOR,
  roomMarkerClassName,
} from "./markerMarkup";

function addTreeLayer(
  map: MapLibreMapInstance,
  id: string,
  sourceLayer: string,
  iconImage: string,
  options: {
    minzoom: number;
    maxzoom?: number;
    filter?: maplibregl.FilterSpecification;
    /** Fixed padding — denser at higher zoom via separate layers / lower values. */
    iconPadding: number;
    iconSize: maplibregl.ExpressionSpecification;
  },
) {
  if (map.getLayer(id) || !map.getSource("openmaptiles")) return;
  map.addLayer({
    id,
    type: "symbol",
    source: "openmaptiles",
    "source-layer": sourceLayer,
    minzoom: options.minzoom,
    ...(options.maxzoom != null ? { maxzoom: options.maxzoom } : {}),
    ...(options.filter ? { filter: options.filter } : {}),
    layout: {
      "icon-image": iconImage,
      "icon-size": options.iconSize,
      "icon-allow-overlap": false,
      "icon-ignore-placement": false,
      "icon-padding": options.iconPadding,
      "icon-anchor": "bottom",
      "text-optional": true,
    },
    paint: {
      "icon-opacity": 0.95,
    },
  });
}

/** Apply cozy daytime patterns + tree sprites after style + images are ready. */
function applyIeumPixelWorld(map: MapLibreMapInstance) {
  registerIeumPixelImages(map);

  const patternLayers: Array<{ layerId: string; imageId: string }> = [
    { layerId: "water", imageId: IEUM_PIXEL_IMAGE_IDS.waterWave },
    { layerId: "landuse_residential", imageId: IEUM_PIXEL_IMAGE_IDS.grassCity },
    { layerId: "landuse_park", imageId: IEUM_PIXEL_IMAGE_IDS.grassPark },
    { layerId: "landcover_wood", imageId: IEUM_PIXEL_IMAGE_IDS.grassForest },
    // Soft apartment/house fills from real OFM building polygons only.
    { layerId: "building", imageId: IEUM_PIXEL_IMAGE_IDS.buildingWall },
    { layerId: "building_roof", imageId: IEUM_PIXEL_IMAGE_IDS.buildingWall },
  ];

  for (const { layerId, imageId } of patternLayers) {
    if (!map.getLayer(layerId)) continue;
    try {
      map.setPaintProperty(layerId, "fill-pattern", imageId);
    } catch {
      // Keep solid fill-color fallback from style JSON.
    }
  }

  // Trees from real OMT features only (park/wood centroids + peaks) — no mass GeoJSON.
  if (!map.getLayer("ieum-trees-park") && map.getSource("openmaptiles")) {
    map.addLayer({
      id: "ieum-trees-park",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "park",
      minzoom: 10,
      layout: {
        // Stable mix: ~1/3 blossom by name length (deterministic, real features only).
        "icon-image": [
          "case",
          [
            "==",
            ["%", ["length", ["coalesce", ["get", "name"], "park"]], 3],
            0,
          ],
          IEUM_PIXEL_IMAGE_IDS.treeFlower,
          IEUM_PIXEL_IMAGE_IDS.treeDeciduous,
        ],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          0.85,
          13,
          1.15,
          16,
          1.35,
        ],
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        // Denser parks — still collision-aware so rooms stay clickable.
        "icon-padding": 12,
        "icon-anchor": "bottom",
      },
      paint: { "icon-opacity": 0.96 },
    });
  }
  addTreeLayer(map, "ieum-trees-wood", "landcover", IEUM_PIXEL_IMAGE_IDS.treeConifer, {
    minzoom: 9,
    filter: ["==", ["get", "class"], "wood"],
    iconPadding: 14,
    iconSize: [
      "interpolate",
      ["linear"],
      ["zoom"],
      9,
      0.75,
      13,
      1.1,
      15,
      1.25,
    ],
  });
  addTreeLayer(map, "ieum-trees-peak", "mountain_peak", IEUM_PIXEL_IMAGE_IDS.treeConifer, {
    minzoom: 8,
    maxzoom: 14,
    iconPadding: 16,
    iconSize: ["interpolate", ["linear"], ["zoom"], 8, 0.7, 12, 1],
  });

  // POI layers are best-effort — never let one bad expression nuke the basemap.
  try {
    applyIeumPoiLayers(map);
  } catch (err) {
    console.warn("[ieum-map] POI layers skipped:", err);
  }
}

/**
 * Phase 2.6 nationwide — landmarks / stations / metro / airports.
 * Combined korea-poi.geojson now; regional files ready for viewport load.
 * GPU symbol layers; HTML room markers stay above and remain clickable.
 *
 * MapLibre constraint: each expression may contain at most ONE zoom-based
 * `interpolate`/`step`. Do not nest two zoom interpolates inside `case`.
 */
function applyIeumPoiLayers(map: MapLibreMapInstance) {
  try {
    registerIeumPoiSprites(map);
  } catch (err) {
    console.warn("[ieum-map] POI sprite registration partial/failed:", err);
  }

  if (!map.getSource("ieum-korea-poi")) {
    map.addSource("ieum-korea-poi", {
      type: "geojson",
      data: KOREA_POI_GEOJSON_URL,
    });
  }

  const labelField: maplibregl.ExpressionSpecification = [
    "coalesce",
    ["get", "nameKo"],
    ["get", "name"],
  ];
  const zoomReady: maplibregl.FilterSpecification = [
    "<=",
    ["coalesce", ["get", "minzoom"], 0],
    ["zoom"],
  ];
  const src = "ieum-korea-poi";

  // Airports (far zoom / city icons)
  if (!map.getLayer("ieum-poi-airports")) {
    map.addLayer({
      id: "ieum-poi-airports",
      type: "symbol",
      source: src,
      filter: ["all", ["==", ["get", "kind"], "airport"], zoomReady],
      minzoom: 8,
      layout: {
        "icon-image": ["get", "sprite"],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          8,
          0.9,
          12,
          1.15,
          15,
          1.3,
        ],
        "icon-anchor": "bottom",
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 16,
        "symbol-sort-key": ["-", 0, ["coalesce", ["get", "priority"], 0]],
        "text-field": labelField,
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 8, 11, 13, 13],
        "text-offset": [0, 0.95],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 6,
      },
      paint: {
        "text-color": "#1e3a2f",
        "text-halo-color": "#fff8ea",
        "text-halo-width": 1.6,
        "icon-opacity": 0.98,
      },
    });
  }

  // Unique major landmarks — dominate rooms (~100–150px @ z13–14)
  if (!map.getLayer("ieum-poi-landmarks-unique")) {
    map.addLayer({
      id: "ieum-poi-landmarks-unique",
      type: "symbol",
      source: src,
      filter: [
        "all",
        ["==", ["get", "kind"], "landmark"],
        ["==", ["get", "unique"], true],
        zoomReady,
      ],
      minzoom: 8,
      layout: {
        "icon-image": ["get", "sprite"],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          9,
          0.95,
          13,
          1.3,
          15,
          1.5,
        ],
        "icon-anchor": "bottom",
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 12,
        "symbol-sort-key": ["-", 0, ["coalesce", ["get", "priority"], 0]],
        "text-field": ["step", ["zoom"], "", 11, labelField],
        "text-font": ["Noto Sans Bold"],
        "text-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          11,
          12,
          15,
          14,
        ],
        "text-offset": [0, 0.9],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 8,
      },
      paint: {
        "text-color": "#1e3a2f",
        "text-halo-color": "#fff8ea",
        "text-halo-width": 1.8,
        "icon-opacity": 1,
      },
    });
  }

  // Shared category tourism POIs — mid zoom; smaller than unique icons
  if (!map.getLayer("ieum-poi-landmarks-shared")) {
    map.addLayer({
      id: "ieum-poi-landmarks-shared",
      type: "symbol",
      source: src,
      filter: [
        "all",
        ["==", ["get", "kind"], "landmark"],
        ["!=", ["get", "unique"], true],
        zoomReady,
      ],
      minzoom: 10,
      layout: {
        "icon-image": ["get", "sprite"],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          11,
          0.95,
          14,
          1.15,
          16,
          1.3,
        ],
        "icon-anchor": "bottom",
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 18,
        "symbol-sort-key": ["-", 0, ["coalesce", ["get", "priority"], 0]],
        "text-field": ["step", ["zoom"], "", 13, labelField],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-offset": [0, 0.95],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 6,
      },
      paint: {
        "text-color": "#1e3a2f",
        "text-halo-color": "#fff8ea",
        "text-halo-width": 1.4,
        "icon-opacity": 0.96,
      },
    });
  }

  // Unique major rail (e.g. Seoul Station) — separate layer so icon-size has
  // only one zoom interpolate (MapLibre forbids two nested in `case`).
  if (!map.getLayer("ieum-poi-stations-unique")) {
    map.addLayer({
      id: "ieum-poi-stations-unique",
      type: "symbol",
      source: src,
      filter: [
        "all",
        ["==", ["get", "kind"], "station"],
        ["==", ["get", "unique"], true],
        zoomReady,
      ],
      minzoom: 9,
      layout: {
        "icon-image": ["get", "sprite"],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          1.1,
          13,
          1.45,
          15,
          1.6,
        ],
        "icon-anchor": "bottom",
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 16,
        "symbol-sort-key": ["-", 0, ["coalesce", ["get", "priority"], 0]],
        "text-field": ["step", ["zoom"], "", 11, labelField],
        "text-font": ["Noto Sans Bold"],
        "text-size": 12,
        "text-offset": [0, 0.9],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 6,
      },
      paint: {
        "text-color": "#1e3a2f",
        "text-halo-color": "#fff8ea",
        "text-halo-width": 1.5,
        "icon-opacity": 0.98,
      },
    });
  }

  // Shared rail stations — ~80–100px @ z13
  if (!map.getLayer("ieum-poi-stations")) {
    map.addLayer({
      id: "ieum-poi-stations",
      type: "symbol",
      source: src,
      filter: [
        "all",
        ["==", ["get", "kind"], "station"],
        ["!=", ["get", "unique"], true],
        zoomReady,
      ],
      minzoom: 9,
      layout: {
        "icon-image": ["get", "sprite"],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          1.0,
          13,
          1.35,
          15,
          1.5,
        ],
        "icon-anchor": "bottom",
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 16,
        "symbol-sort-key": ["-", 0, ["coalesce", ["get", "priority"], 0]],
        "text-field": ["step", ["zoom"], "", 11, labelField],
        "text-font": ["Noto Sans Bold"],
        "text-size": 12,
        "text-offset": [0, 0.9],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 6,
      },
      paint: {
        "text-color": "#1e3a2f",
        "text-halo-color": "#fff8ea",
        "text-halo-width": 1.5,
        "icon-opacity": 0.98,
      },
    });
  }

  // Metro — high zoom; padding protects room click targets
  if (!map.getLayer("ieum-poi-metro")) {
    map.addLayer({
      id: "ieum-poi-metro",
      type: "symbol",
      source: src,
      filter: ["all", ["==", ["get", "kind"], "metro"], zoomReady],
      minzoom: 13,
      layout: {
        "icon-image": ["get", "sprite"],
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          13,
          1.0,
          16,
          1.2,
        ],
        "icon-anchor": "center",
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 28,
        "symbol-sort-key": ["-", 0, ["coalesce", ["get", "priority"], 0]],
        "text-field": ["step", ["zoom"], "", 14, labelField],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-offset": [0, 1.2],
        "text-anchor": "top",
        "text-optional": true,
        "text-padding": 8,
      },
      paint: {
        "text-color": "#1f6fb8",
        "text-halo-color": "#fff8ea",
        "text-halo-width": 1.4,
        "icon-opacity": 0.95,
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
  /** Phase 3 real presence counts — never mock occupantCount. */
  activeCounts?: Record<string, number>;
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
  activeCounts = {},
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
      // After the base style is up, ignore layer/sprite/tile noise so one bad
      // POI expression cannot force Leaflet. Only pre-load style failures fall back.
      if (map.isStyleLoaded()) {
        console.warn("[ieum-map] MapLibre non-fatal:", message);
        return;
      }
      // Style still loading — only abort on hard style/source failures.
      const lower = message.toLowerCase();
      const nonFatal =
        lower.includes("icon-size") ||
        lower.includes("icon-image") ||
        lower.includes("styleimagemissing") ||
        lower.includes("layers.");
      if (nonFatal) {
        console.warn("[ieum-map] MapLibre layer warning during load:", message);
        return;
      }
      fail(message);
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
      const live = activeCounts[room.id] ?? 0;
      const active = live >= 1;
      upsert(
        `room:${room.id}`,
        "room",
        room.lat,
        room.lng,
        roomMarkerClassName({ selected, active }),
        buildRoomMarkerInnerHtml(
          escapeHtml(room.name),
          escapeHtml(room.topic),
          { occupantBadge: active ? live : undefined },
        ),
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
  }, [rooms, selectedId, draftPick, userLocation, searchHighlight, activeCounts]);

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
