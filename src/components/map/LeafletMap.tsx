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
import type { MapPick } from "@/lib/map/types";
import { readMapViewSession, type MapView } from "@/lib/map/view-session";
import type { Room } from "@/lib/rooms/types";
import { createDraftDivIcon, createRoomDivIcon } from "./leafletIcons";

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

export function LeafletMap({
  rooms,
  selectedId,
  onSelect,
  pickMode = false,
  draftPick = null,
  onPick,
  initialView,
  onViewChange,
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
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ZoomControl position="bottomright" />
      <InvalidateSize />
      <ViewReporter onViewChange={onViewChange} />
      <PickModeCursor enabled={pickMode} />
      <MapClickHandler enabled={pickMode} onPick={onPick} />
      <FocusSelected
        rooms={rooms}
        selectedId={selectedId}
        pickMode={pickMode}
      />
      {rooms.map((room) => (
        <Marker
          key={room.id}
          position={[room.lat, room.lng]}
          icon={createRoomDivIcon(room.name, room.topic)}
          eventHandlers={{
            click: () => {
              if (pickMode) {
                onPick?.({ lat: room.lat, lng: room.lng });
                return;
              }
              onSelect(room);
            },
          }}
          opacity={selectedId && selectedId !== room.id ? 0.72 : 1}
        />
      ))}
      {draftPick ? (
        <Marker
          position={[draftPick.lat, draftPick.lng]}
          icon={createDraftDivIcon()}
          interactive={false}
        />
      ) : null}
    </SafeMapContainer>
  );
}
