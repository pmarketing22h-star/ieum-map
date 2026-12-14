"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
  ZoomControl,
} from "react-leaflet";
import {
  LeafletContext,
  createLeafletContext,
} from "@react-leaflet/core";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { EventMapItem } from "@/lib/events/collision";
import { IEUM_LEAFLET_BASEMAP } from "@/lib/map/basemap";
import { registerMapZoomHandler } from "@/lib/map/map-zoom-bus";
import type { MapFocusRequest, MapPick } from "@/lib/map/types";
import { readMapViewSession, type MapView } from "@/lib/map/view-session";
import type { Room } from "@/lib/rooms/types";
import {
  createClusterDivIcon,
  createDraftDivIcon,
  createEventDivIcon,
  createRoomDivIcon,
  createSearchResultDivIcon,
  createUserLocationDivIcon,
} from "./leafletIcons";

export type { MapPick };

interface LeafletMapProps {
  rooms: Room[];
  selectedId: string | null;
  onSelect: (room: Room) => void;
  pickMode?: boolean;
  draftPick?: MapPick | null;
  onPick?: (pick: MapPick) => void;
  /** Restored camera from before room enter. */
  initialView: MapView;
  onViewChange?: (view: MapView) => void;
  /** GPS blue marker (not a room / draft). */
  userLocation?: MapPick | null;
  /** Temporary search highlight (not a room / draft). */
  searchHighlight?: (MapPick & { label?: string }) | null;
  /** Phase 3 real presence counts — never mock occupantCount. */
  activeCounts?: Record<string, number>;
  /** External pan from GPS / search — independent of room FocusSelected. */
  focusRequest?: MapFocusRequest | null;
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

type LeafletContextValue = ReturnType<typeof createLeafletContext>;

/**
 * react-leaflet MapContainer keeps mapInstanceRef after detach, so App Router
 * soft-nav / Strict Mode remounts hit "Map container is being reused".
 * This wrapper clears the instance on null ref and scrubs leftover _leaflet_id.
 */
function SafeMapContainer({
  initialView,
  className,
  zoomControl = true,
  scrollWheelZoom = true,
  children,
}: {
  initialView: MapView;
  className?: string;
  zoomControl?: boolean;
  scrollWheelZoom?: boolean;
  children?: ReactNode;
}) {
  const [context, setContext] = useState<LeafletContextValue | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  // Prop snapshot for this mount (parent remounts via key when restoring).
  const bootViewRef = useRef(initialView);

  const mapRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === null) {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }
        setContext(null);
        return;
      }

      if (mapInstanceRef.current) return;

      // Leftover id from a prior instance on a recycled DOM node.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (node as any)._leaflet_id;

      // sessionStorage wins over any stale React state from App Router cache.
      const boot = readMapViewSession()?.view ?? bootViewRef.current;
      const map = L.map(node, {
        zoomControl,
        scrollWheelZoom,
      });
      map.setView([boot.lat, boot.lng], boot.zoom);
      mapInstanceRef.current = map;
      setContext(createLeafletContext(map));
    },
    [zoomControl, scrollWheelZoom],
  );

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div ref={mapRef} className={className}>
      {context ? (
        <LeafletContext value={context}>{children}</LeafletContext>
      ) : null}
    </div>
  );
}

function InvalidateSize() {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 50);
    return () => window.clearTimeout(timer);
  }, [map]);
  return null;
}

/** Persist pan/zoom without fighting restored camera on first mount. */
function ViewReporter({ onViewChange }: { onViewChange?: (view: MapView) => void }) {
  const map = useMap();
  useEffect(() => {
    if (!onViewChange) return;
    const publish = () => {
      const center = map.getCenter();
      onViewChange({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
      });
    };
    map.on("moveend", publish);
    map.on("zoomend", publish);
    return () => {
      map.off("moveend", publish);
      map.off("zoomend", publish);
    };
  }, [map, onViewChange]);
  return null;
}

function FocusSelected({
  rooms,
  selectedId,
  pickMode,
}: {
  rooms: Room[];
  selectedId: string | null;
  pickMode?: boolean;
}) {
  const map = useMap();
  const prevId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (pickMode) return;
    // Skip first paint so restored camera (and reopen preview) keep position.
    if (prevId.current === undefined) {
      prevId.current = selectedId;
      return;
    }
    if (prevId.current === selectedId) return;
    prevId.current = selectedId;
    if (!selectedId) return;
    const room = rooms.find((r) => r.id === selectedId);
    if (!room) return;
    map.panTo([room.lat, room.lng], { animate: true });
  }, [map, rooms, selectedId, pickMode]);

  return null;
}

/** GPS / search camera moves — never writes draftPick or selects a room. */
function FocusExternal({ request }: { request?: MapFocusRequest | null }) {
  const map = useMap();
  const lastId = useRef<number | null>(null);

  useEffect(() => {
    if (!request) return;
    if (lastId.current === request.id) return;
    lastId.current = request.id;
    const { lat, lng } = request.target;
    if (typeof request.zoom === "number") {
      map.setView([lat, lng], request.zoom, { animate: true });
    } else {
      map.panTo([lat, lng], { animate: true });
    }
  }, [map, request]);

  return null;
}

function MapClickHandler({
  enabled,
  onPick,
}: {
  enabled: boolean;
  onPick?: (pick: MapPick) => void;
}) {
  useMapEvents({
    click(event) {
      if (!enabled || !onPick) return;
      onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function PickModeCursor({ enabled }: { enabled: boolean }) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    container.classList.toggle("is-pick-mode", enabled);
    return () => {
      container.classList.remove("is-pick-mode");
    };
  }, [map, enabled]);
  return null;
}

/** Screen-space marker tiers — lat/lng unchanged; labels hide when far. */
function ZoomTier() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const tiers = ["ieum-map--z-far", "ieum-map--z-mid", "ieum-map--z-near"] as const;

    const apply = () => {
      const z = map.getZoom();
      const next =
        z <= 10 ? "ieum-map--z-far" : z <= 12 ? "ieum-map--z-mid" : "ieum-map--z-near";
      for (const tier of tiers) {
        container.classList.toggle(tier, tier === next);
      }
      container.classList.toggle("ieum-map--event-objects", z >= 13);
      container.classList.toggle("ieum-map--event-crisp", z >= 16);
    };

    apply();
    map.on("zoomend", apply);
    return () => {
      map.off("zoomend", apply);
      for (const tier of tiers) container.classList.remove(tier);
      container.classList.remove("ieum-map--event-objects", "ieum-map--event-crisp");
    };
  }, [map]);
  return null;
}

/** Phase 10.1.1 — mobile FAB zoom buttons → Leaflet zoom. */
function ZoomBusBridge() {
  const map = useMap();
  useEffect(() => {
    return registerMapZoomHandler((delta) => {
      map.setZoom(map.getZoom() + delta);
    });
  }, [map]);
  return null;
}

export function LeafletMap({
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
  eventItems = [],
  selectedEventId = null,
  onEventItemClick,
  interestMatchedRoomIds,
  interestMatchedEventIds,
  savedEventIds,
}: LeafletMapProps) {
  useEffect(() => {
    // Avoid default marker asset 404s under Next bundling.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (L.Icon.Default.prototype as any)._getIconUrl;
  }, []);

  return (
    <SafeMapContainer
      initialView={initialView}
      className="ieum-map-canvas"
      zoomControl={false}
      scrollWheelZoom
    >
      <TileLayer
        attribution={IEUM_LEAFLET_BASEMAP.attribution}
        url={IEUM_LEAFLET_BASEMAP.url}
        subdomains={IEUM_LEAFLET_BASEMAP.subdomains}
        maxZoom={IEUM_LEAFLET_BASEMAP.maxZoom}
      />
      <ZoomControl position="bottomright" />
      <InvalidateSize />
      <ZoomTier />
      <ZoomBusBridge />
      <ViewReporter onViewChange={onViewChange} />
      <PickModeCursor enabled={pickMode} />
      <MapClickHandler enabled={pickMode} onPick={onPick} />
      <FocusSelected
        rooms={rooms}
        selectedId={selectedId}
        pickMode={pickMode}
      />
      <FocusExternal request={focusRequest} />
      {rooms.map((room) => {
        const live = activeCounts[room.id] ?? 0;
        const active = live >= 1;
        const interestMatch = interestMatchedRoomIds?.has(room.id) ?? false;
        return (
          <Marker
            key={room.id}
            position={[room.lat, room.lng]}
            icon={createRoomDivIcon(room.name, room.topic, {
              selected: selectedId === room.id,
              active,
              occupantBadge: active ? live : undefined,
              interestMatch,
            })}
            eventHandlers={{
              click: () => {
                if (pickMode) {
                  onPick?.({ lat: room.lat, lng: room.lng });
                  return;
                }
                onSelect(room);
              },
            }}
            opacity={selectedId && selectedId !== room.id ? 0.88 : 1}
            zIndexOffset={selectedId === room.id ? 200 : 0}
          />
        );
      })}
      {eventItems.map((item) => {
        if (item.kind === "cluster") {
          return (
            <Marker
              key={item.id}
              position={[item.lat, item.lng]}
              icon={createClusterDivIcon(item.count)}
              eventHandlers={{
                click: () => {
                  if (pickMode) {
                    onPick?.({ lat: item.lat, lng: item.lng });
                    return;
                  }
                  onEventItemClick?.(item);
                },
              }}
              zIndexOffset={50}
            />
          );
        }
        const selected = selectedEventId === item.event.id;
        const interestMatch =
          interestMatchedEventIds?.has(item.event.id) ?? false;
        // Canonical event.id only — never layout `event:` / `cluster:` keys.
        const saved =
          item.stack.some((ev) => savedEventIds?.has(ev.id) ?? false) ||
          (savedEventIds?.has(item.event.id) ?? false);
        return (
          <Marker
            key={item.id}
            position={[item.lat, item.lng]}
            icon={createEventDivIcon(item.event, {
              selected,
              stackCount: item.stack.length,
              zoom: initialView.zoom,
              interestMatch,
              saved,
            })}
            eventHandlers={{
              click: () => {
                if (pickMode) {
                  onPick?.({ lat: item.lat, lng: item.lng });
                  return;
                }
                onEventItemClick?.(item);
              },
            }}
            zIndexOffset={selected ? 180 : 55}
          />
        );
      })}
      {draftPick ? (
        <Marker
          position={[draftPick.lat, draftPick.lng]}
          icon={createDraftDivIcon()}
          interactive={false}
        />
      ) : null}
      {userLocation ? (
        <Marker
          position={[userLocation.lat, userLocation.lng]}
          icon={createUserLocationDivIcon()}
          interactive={false}
          keyboard={false}
          zIndexOffset={400}
        />
      ) : null}
      {searchHighlight ? (
        <Marker
          position={[searchHighlight.lat, searchHighlight.lng]}
          icon={createSearchResultDivIcon(
            searchHighlight.label?.trim() || "검색 결과",
          )}
          interactive={false}
          keyboard={false}
          zIndexOffset={350}
        />
      ) : null}
    </SafeMapContainer>
  );
}
