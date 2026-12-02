"use client";

import { useEffect } from "react";
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  ZoomControl,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DEFAULT_ZOOM, SEOUL_CENTER } from "@/lib/rooms/sample-rooms";
import type { Room } from "@/lib/rooms/types";
import { createRoomDivIcon } from "./leafletIcons";

interface LeafletMapProps {
  rooms: Room[];
  selectedId: string | null;
  onSelect: (room: Room) => void;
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
}: {
  rooms: Room[];
  selectedId: string | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (!selectedId) return;
    const room = rooms.find((r) => r.id === selectedId);
    if (!room) return;
    map.panTo([room.lat, room.lng], { animate: true });
  }, [map, rooms, selectedId]);
  return null;
}

export function LeafletMap({ rooms, selectedId, onSelect }: LeafletMapProps) {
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
      <FocusSelected rooms={rooms} selectedId={selectedId} />
      {rooms.map((room) => (
        <Marker
          key={room.id}
          position={[room.lat, room.lng]}
          icon={createRoomDivIcon(room.name, room.topic)}
          eventHandlers={{
            click: () => onSelect(room),
          }}
          opacity={selectedId && selectedId !== room.id ? 0.72 : 1}
        />
      ))}
    </MapContainer>
  );
}
