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
import { DEFAULT_ZOOM, SEOUL_CENTER } from "@/lib/rooms/sample-rooms";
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
}

type LeafletContextValue = ReturnType<typeof createLeafletContext>;

/**
 * react-leaflet MapContainer keeps mapInstanceRef after detach, so App Router
 * soft-nav / Strict Mode remounts hit "Map container is being reused".
 * This wrapper clears the instance on null ref and scrubs leftover _leaflet_id.
 */
function SafeMapContainer({
  centerLat,
  centerLng,
  zoom,
  className,
  zoomControl = true,
  scrollWheelZoom = true,
  children,
}: {
  centerLat: number;
  centerLng: number;
  zoom: number;
  className?: string;
  zoomControl?: boolean;
  scrollWheelZoom?: boolean;
  children?: ReactNode;
}) {
  const [context, setContext] = useState<LeafletContextValue | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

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

      const map = L.map(node, {
        zoomControl,
        scrollWheelZoom,
      });
      map.setView([centerLat, centerLng], zoom);
      mapInstanceRef.current = map;
      setContext(createLeafletContext(map));
    },
    [centerLat, centerLng, zoom, zoomControl, scrollWheelZoom],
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
  useEffect(() => {
    if (pickMode || !selectedId) return;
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
}: LeafletMapProps) {
  useEffect(() => {
    // Avoid default marker asset 404s under Next bundling.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (L.Icon.Default.prototype as any)._getIconUrl;
  }, []);

  return (
    <SafeMapContainer
      centerLat={SEOUL_CENTER.lat}
      centerLng={SEOUL_CENTER.lng}
      zoom={DEFAULT_ZOOM}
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
