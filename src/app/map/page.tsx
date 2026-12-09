import { Suspense } from "react";
import { SeoulMap } from "@/components/map/SeoulMap";
import { getKakaoAppKey, resolveMapProvider } from "@/lib/map/provider";
import {
  getRoomsPersistenceMode,
  listRooms,
} from "@/lib/rooms/repository";

async function MapHome() {
  const rooms = await listRooms();
  const provider = resolveMapProvider();
  const kakaoAppKey = getKakaoAppKey();
  const mode = getRoomsPersistenceMode();
  const persistenceLabel =
    mode === "file" ? "File" : mode === "hybrid" ? "Supabase" : "Supabase";

  return (
    <SeoulMap
      rooms={rooms}
      provider={provider}
      kakaoAppKey={kakaoAppKey}
      persistenceLabel={persistenceLabel}
    />
  );
}

/** Phase 7.6 — map moved from `/` to `/map` (HOME stays `/home` later). */
export default function MapPage() {
  return (
    <main>
      <Suspense
        fallback={<div className="ieum-map-loading">서울 맵 불러오는 중…</div>}
      >
        <MapHome />
      </Suspense>
    </main>
  );
}
