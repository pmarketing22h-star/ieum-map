"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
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
}

export function SeoulMap({ rooms, provider, kakaoAppKey }: SeoulMapProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const selected = useMemo(
    () => rooms.find((room) => room.id === selectedId) ?? null,
    [rooms, selectedId],
  );

  const providerLabel =
    provider === "kakao" ? "Kakao Maps" : "Leaflet · OSM";

  return (
    <div className="seoul-map">
      <MapChrome
        providerLabel={providerLabel}
        roomCount={rooms.length}
        onCreateRoom={() => setCreateOpen(true)}
      />

      <div className="seoul-map__stage">
        {provider === "kakao" && kakaoAppKey ? (
          <KakaoMap
            appKey={kakaoAppKey}
            rooms={rooms}
            selectedId={selectedId}
            onSelect={(room) => setSelectedId(room.id)}
          />
        ) : (
          <LeafletMap
            rooms={rooms}
            selectedId={selectedId}
            onSelect={(room) => setSelectedId(room.id)}
          />
        )}
      </div>

      {selected ? (
        <RoomPreview room={selected} onClose={() => setSelectedId(null)} />
      ) : null}

      <CreateRoomShell open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
