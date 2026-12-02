"use client";

import { useEffect } from "react";
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
  ZoomControl,
} from "react-leaflet";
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
    <MapContainer
      center={[SEOUL_CENTER.lat, SEOUL_CENTER.lng]}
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
      <FocusSelected rooms={rooms} selectedId={selectedId} pickMode={pickMode} />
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
    </MapContainer>
  );
}
