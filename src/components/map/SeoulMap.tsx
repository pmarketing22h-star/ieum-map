"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { MapPick } from "@/lib/map/types";
import {
  DEFAULT_MAP_VIEW,
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
  type MapView,
} from "@/lib/map/view-session";
import type { Room } from "@/lib/rooms/types";
import { CreateRoomShell } from "./CreateRoomShell";
import { MapChrome } from "./MapChrome";
import { RoomPreview } from "./RoomPreview";

const LeafletMap = dynamic(
  () => import("./LeafletMap").then((m) => m.LeafletMap),
  {
    ssr: false,
    loading: () => <div className="ieum-map-loading">서울 맵 불러오는 중…</div>,
  },
);

const KakaoMap = dynamic(
  () => import("./KakaoMap").then((m) => m.KakaoMap),
  {
    ssr: false,
    loading: () => <div className="ieum-map-loading">카카오맵 불러오는 중…</div>,
  },
);

interface SeoulMapProps {
  rooms: Room[];
  provider: "kakao" | "leaflet";
  kakaoAppKey?: string;
  persistenceLabel?: string;
}

const emptySubscribe = () => () => {};

function SeoulMapClient({
  rooms: initialRooms,
  provider,
  kakaoAppKey,
  persistenceLabel,
}: SeoulMapProps) {
  // Lazy init runs on client mount only (parent gates on isClient).
  const [boot] = useState(() => readMapViewSession());
  const [rooms, setRooms] = useState(() =>
    mergeRoomLists(initialRooms, boot?.rooms),
  );
  // Do not restore selection — preview would cover the map the user just left.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<MapView>(
    () => boot?.view ?? DEFAULT_MAP_VIEW,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [draftPick, setDraftPick] = useState<MapPick | null>(null);

  useEffect(() => {
    writeMapViewSession({
      view,
      rooms,
      selectedId: null,
    });
  }, [view, rooms]);

  const selected = useMemo(
    () => rooms.find((room) => room.id === selectedId) ?? null,
    [rooms, selectedId],
  );

  const providerLabel = [
    provider === "kakao" ? "Kakao Maps" : "Leaflet · OSM",
    persistenceLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  function openCreate() {
    setSelectedId(null);
    setDraftPick(null);
    setCreateOpen(true);
  }

  function closeCreate() {
    setCreateOpen(false);
    setDraftPick(null);
  }

  function handleCreated(room: Room) {
    setRooms((prev) => {
      if (prev.some((item) => item.id === room.id)) return prev;
      return [...prev, room];
    });
    setCreateOpen(false);
    setDraftPick(null);
    setSelectedId(room.id);
  }

  function handleViewChange(next: MapView) {
    setView(next);
    // Sync write so a fast enter-room click cannot race the effect.
    writeMapViewSession({
      view: next,
      rooms,
      selectedId: null,
    });
  }

  return (
    <div className={`seoul-map${createOpen ? " seoul-map--creating" : ""}`}>
      <MapChrome
        providerLabel={providerLabel}
        roomCount={rooms.length}
        onCreateRoom={openCreate}
      />

      {createOpen ? (
        <div className="map-pick-banner" aria-live="polite">
          <span className="map-pick-banner__pixel">＋</span>
          지도를 탭해 새 방 위치를 고르세요
        </div>
      ) : null}

      <div className="seoul-map__stage">
        {provider === "kakao" && kakaoAppKey ? (
          <KakaoMap
            appKey={kakaoAppKey}
            rooms={rooms}
            selectedId={selectedId}
            onSelect={(room) => setSelectedId(room.id)}
            pickMode={createOpen}
            draftPick={draftPick}
            onPick={setDraftPick}
            initialView={view}
            onViewChange={handleViewChange}
          />
        ) : (
          <LeafletMap
            rooms={rooms}
            selectedId={selectedId}
            onSelect={(room) => setSelectedId(room.id)}
            pickMode={createOpen}
            draftPick={draftPick}
            onPick={setDraftPick}
            initialView={view}
            onViewChange={handleViewChange}
          />
        )}
      </div>

      {!createOpen && selected ? (
        <RoomPreview room={selected} onClose={() => setSelectedId(null)} />
      ) : null}

      <CreateRoomShell
        open={createOpen}
        draftPick={draftPick}
        onClose={closeCreate}
        onCreated={handleCreated}
      />
    </div>
  );
}

/** Client-only mount so sessionStorage restore runs in useState initializers. */
export function SeoulMap(props: SeoulMapProps) {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  if (!isClient) {
    return <div className="ieum-map-loading">서울 맵 불러오는 중…</div>;
  }
  return <SeoulMapClient {...props} />;
}
