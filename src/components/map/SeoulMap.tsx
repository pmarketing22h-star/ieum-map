"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  geoErrorMessage,
  getCurrentUserPosition,
  isGeolocationAvailable,
} from "@/lib/map/geolocation";
import type {
  GeoStatus,
  MapFocusRequest,
  MapPick,
  PlaceSearchResult,
} from "@/lib/map/types";
import { useMapActiveRooms } from "@/lib/map/use-map-active-rooms";
import {
  DEFAULT_MAP_VIEW,
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
  type MapView,
} from "@/lib/map/view-session";
import { hasHostToken, listHostRoomHints } from "@/lib/rooms/host-token";
import type { Room } from "@/lib/rooms/types";
import { CreateRoomShell } from "./CreateRoomShell";
import { MapChrome } from "./MapChrome";
import { RoomPreview } from "./RoomPreview";

function restoreCreatedHostIds(): Record<string, true> {
  const out: Record<string, true> = {};
  for (const id of listHostRoomHints()) {
    // Only restore rooms that still have a real host token on this device.
    if (hasHostToken(id)) out[id] = true;
  }
  return out;
}

const LeafletMap = dynamic(
  () => import("./LeafletMap").then((m) => m.LeafletMap),
  {
    ssr: false,
    loading: () => <div className="ieum-map-loading">서울 맵 불러오는 중…</div>,
  },
);

const MapLibreMap = dynamic(
  () => import("./MapLibreMap").then((m) => m.MapLibreMap),
  {
    ssr: false,
    loading: () => <div className="ieum-map-loading">픽셀 맵 불러오는 중…</div>,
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
  provider: "kakao" | "maplibre" | "leaflet";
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
  /** Room ids with a host token on this device — UI hint (not authorization). */
  const [createdHostIds, setCreatedHostIds] = useState<Record<string, true>>(
    () => restoreCreatedHostIds(),
  );
  const [draftPick, setDraftPick] = useState<MapPick | null>(null);
  const [userLocation, setUserLocation] = useState<MapPick | null>(null);
  const [searchHighlight, setSearchHighlight] = useState<
    (MapPick & { label?: string }) | null
  >(null);
  const [focusRequest, setFocusRequest] = useState<MapFocusRequest | null>(
    null,
  );
  const [geoStatus, setGeoStatus] = useState<GeoStatus>("idle");
  const { counts: activeCounts, featureLive: activeFeatureLive } =
    useMapActiveRooms();
  const [banner, setBanner] = useState<string | null>(null);
  const focusSeq = useRef(0);
  const bannerTimer = useRef<number | null>(null);
  const [geoSupported] = useState(() => isGeolocationAvailable());
  /** MapLibre → Leaflet OSM fallback (tile/style/WebGL failure). Kakao path unchanged. */
  const [mapEngine, setMapEngine] = useState<"maplibre" | "leaflet">(() =>
    provider === "leaflet" ? "leaflet" : "maplibre",
  );

  useEffect(() => {
    writeMapViewSession({
      view,
      rooms,
      selectedId: null,
    });
  }, [view, rooms]);

  useEffect(() => {
    return () => {
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    };
  }, []);

  const selected = useMemo(
    () => rooms.find((room) => room.id === selectedId) ?? null,
    [rooms, selectedId],
  );

  const providerLabel = [
    provider === "kakao"
      ? "Kakao Maps"
      : mapEngine === "maplibre"
        ? "MapLibre · OpenFreeMap"
        : "Leaflet · OSM",
    persistenceLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  function showBanner(message: string, ms = 4200) {
    setBanner(message);
    if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => setBanner(null), ms);
  }

  function requestFocus(target: MapPick, zoom?: number) {
    focusSeq.current += 1;
    setFocusRequest({
      id: focusSeq.current,
      target,
      zoom,
    });
  }

  function openCreate() {
    setSelectedId(null);
    setDraftPick(null);
    setCreateOpen(true);
  }

  function closeCreate() {
    setCreateOpen(false);
    setDraftPick(null);
  }

  function handleCreated(
    room: Room,
    isHost: boolean,
    meta?: { hostDeleteSetupRequired: boolean; hostDeleteSetupHint: string | null },
  ) {
    setRooms((prev) => {
      if (prev.some((item) => item.id === room.id)) return prev;
      return [...prev, room];
    });
    // Only mark host when plaintext token was stored — avoids fake delete UI.
    // Display is client-token only; server DELETE auth is separate.
    if (isHost) {
      setCreatedHostIds((prev) => ({ ...prev, [room.id]: true }));
    } else if (meta?.hostDeleteSetupRequired) {
      // Legacy create (Preview missing 005): no hostToken → no 「방 삭제」.
      showBanner(
        meta.hostDeleteSetupHint ??
          "방 삭제가 비활성입니다. Preview DB에 005_room_host_token.sql 적용 후 새 방을 만들어 주세요.",
        10000,
      );
    }
    setCreateOpen(false);
    setDraftPick(null);
    setSelectedId(room.id);
  }

  function handleDeleted(roomId: string) {
    setRooms((prev) => {
      const next = prev.filter((room) => room.id !== roomId);
      writeMapViewSession({
        view,
        rooms: next,
        selectedId: null,
      });
      return next;
    });
    setCreatedHostIds((prev) => {
      if (!prev[roomId]) return prev;
      const next = { ...prev };
      delete next[roomId];
      return next;
    });
    setSelectedId(null);
    showBanner("방이 삭제되었습니다.");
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

  async function handleLocate() {
    if (!geoSupported) {
      showBanner(geoErrorMessage("unsupported"));
      return;
    }
    setGeoStatus("locating");
    const result = await getCurrentUserPosition();
    if (!result.ok) {
      setGeoStatus("error");
      showBanner(result.message);
      return;
    }
    // Camera + blue marker only — never overwrite draftPick in create mode.
    setUserLocation(result.position);
    setGeoStatus("ready");
    requestFocus(result.position, Math.max(view.zoom, 15));
  }

  function handleSearchSelect(result: PlaceSearchResult) {
    const target = { lat: result.lat, lng: result.lng };
    setSearchHighlight({ ...target, label: result.label });
    requestFocus(target, Math.max(view.zoom, 15));
  }

  function handleSearchClear() {
    setSearchHighlight(null);
  }

  const mapSharedProps = {
    rooms,
    selectedId,
    onSelect: (room: Room) => setSelectedId(room.id),
    pickMode: createOpen,
    draftPick,
    onPick: setDraftPick,
    initialView: view,
    onViewChange: handleViewChange,
    userLocation,
    searchHighlight,
    focusRequest,
    activeCounts,
  };

  return (
    <div className={`seoul-map${createOpen ? " seoul-map--creating" : ""}`}>
      <MapChrome
        providerLabel={providerLabel}
        roomCount={rooms.length}
        onCreateRoom={openCreate}
        onLocate={() => {
          void handleLocate();
        }}
        geoStatus={geoStatus}
        geoSupported={geoSupported}
        onSearchSelect={handleSearchSelect}
        onSearchClear={handleSearchClear}
        showActiveLegend={activeFeatureLive}
      />

      {createOpen ? (
        <div className="map-pick-banner" aria-live="polite">
          <span className="map-pick-banner__pixel">＋</span>
          지도를 탭해 새 방 위치를 고르세요
        </div>
      ) : null}

      {banner ? (
        <div className="map-status-banner" role="status" aria-live="polite">
          {banner}
        </div>
      ) : null}

      <div className="seoul-map__stage">
        {provider === "kakao" && kakaoAppKey ? (
          <KakaoMap appKey={kakaoAppKey} {...mapSharedProps} />
        ) : mapEngine === "maplibre" ? (
          <MapLibreMap
            {...mapSharedProps}
            onEngineFailure={(reason) => {
              console.warn("[ieum-map] MapLibre fallback to Leaflet:", reason);
              setMapEngine("leaflet");
              showBanner(
                "픽셀 맵을 불러오지 못해 OSM 지도로 전환했습니다.",
                5200,
              );
            }}
          />
        ) : (
          <LeafletMap {...mapSharedProps} />
        )}
      </div>

      {!createOpen && selected ? (
        <RoomPreview
          key={selected.id}
          room={selected}
          assumeHost={Boolean(createdHostIds[selected.id])}
          onClose={() => setSelectedId(null)}
          onDeleted={handleDeleted}
        />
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
