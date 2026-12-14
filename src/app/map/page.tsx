import { Suspense } from "react";
import { SeoulMap } from "@/components/map/SeoulMap";
import { IeumAppNav } from "@/components/nav/IeumAppNav";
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

/** Phase 9.1 — keep mobile bottom shell during Suspense map load. */
function MapLoadingShell() {
  return (
    <div className="seoul-map ieum-map-loading-shell">
      <IeumAppNav active="map" variant="overlay" />
      <div className="ieum-map-loading">서울 맵 불러오는 중…</div>
    </div>
  );
}

/** Phase 7.6/7.7 — map at `/map`; HOME hub at `/home`. */
export default function MapPage() {
  return (
    <main>
      <Suspense fallback={<MapLoadingShell />}>
        <MapHome />
      </Suspense>
    </main>
  );
}
