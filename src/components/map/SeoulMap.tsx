"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  clearChestFly,
  readChestFly,
  type ChestFlyPayload,
} from "@/lib/auth/chest-fly";
import { hasSaveSnapshotCoords, placeCanonicalKey } from "@/lib/auth/saves";
import { useAuth } from "@/lib/auth/use-auth";
import { fetchEventsList } from "@/lib/events/client";
import {
  layoutEventsForZoom,
  type EventMapItem,
} from "@/lib/events/collision";
import { filterEvents } from "@/lib/events/filters";
import { formatSeoulTimestamp } from "@/lib/events/status";
import type {
  EventFilterChip,
  EventsSnapshotMeta,
  IeumEventView,
} from "@/lib/events/types";
import {
  geoErrorMessage,
  getCurrentUserPosition,
  isGeolocationAvailable,
} from "@/lib/map/geolocation";
import { lookupKoreaPoi } from "@/lib/map/poi-coords";
import type {
  GeoStatus,
  MapFocusRequest,
  MapPick,
  PlaceSearchResult,
} from "@/lib/map/types";
import { useMapActiveRooms } from "@/lib/map/use-map-active-rooms";
import {
  DEFAULT_MAP_VIEW,
  markRoomDeleted,
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
  type MapView,
} from "@/lib/map/view-session";
import { matchInterests } from "@/lib/matching";
import { fetchRooms } from "@/lib/rooms/client";
import {
  hasHostToken,
  listHostRoomHints,
  setHostTokenOwner,
  subscribeHostTokenOwner,
} from "@/lib/rooms/host-token";
import type { Room } from "@/lib/rooms/types";
import { CreateRoomShell } from "./CreateRoomShell";
import { EventPreview } from "./EventPreview";
import { EventStackList } from "./EventStackList";
import {
  LandmarkPreview,
  type LandmarkPreviewTarget,
} from "./LandmarkPreview";
import { MapChrome } from "./MapChrome";
import { RoomPreview } from "./RoomPreview";
import { SaveSnapshotNotice } from "./SaveSnapshotNotice";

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
  // Phase 6.1/6.2/7.3 — own interests + saves from Auth cache (not per pan). Guests → null.
  const {
    ready: authReady,
    userId,
    ownInterestSlugs,
    interestsReady,
    ownSavedKeys,
    savesReady,
  } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  /** Phase 6.2 — "내 취향" toggle (logged-in only). Default ON. */
  const [interestStarsOn, setInterestStarsOn] = useState(true);
  /** Phase 6.3/7.4/7.6 — deep-link on `/map` (?event= / ?place= / ?room=). */
  const deepLinkApplied = useRef<string | null>(null);
  const [snapshotNotice, setSnapshotNotice] = useState<ChestFlyPayload | null>(
    null,
  );
  const [eventsLoaded, setEventsLoaded] = useState(false);

  // Logout / account switch → clear purple surface; next login starts ON.
  useEffect(() => {
    if (!userId) setInterestStarsOn(true);
  }, [userId]);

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
  /** Room ids with a host token for the active owner — UI hint (not authorization). */
  const [createdHostIds, setCreatedHostIds] = useState<Record<string, true>>(
    () => restoreCreatedHostIds(),
  );

  // Phase 5.5.1 — refresh host chrome when Auth switches member↔guest.
  useEffect(() => {
    // Wait for Auth ready so we do not briefly force guest and hide member delete.
    if (authReady) {
      setHostTokenOwner(
        userId ? { kind: "member", userId } : { kind: "guest" },
      );
    }
    setCreatedHostIds(restoreCreatedHostIds());
    return subscribeHostTokenOwner(() => {
      setCreatedHostIds(restoreCreatedHostIds());
    });
  }, [authReady, userId]);

  // Reconcile room pins with live GET — drops tombstoned + stale SSR leftovers.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const latest = await fetchRooms();
        if (cancelled) return;
        setRooms((prev) => {
          const next = mergeRoomLists(latest, prev);
          writeMapViewSession({
            view,
            rooms: next,
            selectedId: null,
          });
          return next;
        });
      } catch {
        // Keep session merge; soft-nav tombstones still apply.
      }
    })();
    return () => {
      cancelled = true;
    };
    // Mount-only reconcile (view captured for session write).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional boot refetch
  }, []);

  const [draftPick, setDraftPick] = useState<MapPick | null>(null);
  /** Phase 9.1.2 — human label from address/place search (optional). */
  const [draftPickLabel, setDraftPickLabel] = useState<string | null>(null);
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
  const [events, setEvents] = useState<IeumEventView[]>([]);
  const [eventsMeta, setEventsMeta] = useState<EventsSnapshotMeta | null>(null);
  const [eventFilter, setEventFilter] = useState<EventFilterChip>("all");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [eventStack, setEventStack] = useState<{
    title: string;
    events: IeumEventView[];
  } | null>(null);
  const [selectedLandmark, setSelectedLandmark] =
    useState<LandmarkPreviewTarget | null>(null);

  useEffect(() => {
    writeMapViewSession({
      view,
      rooms,
      selectedId: null,
    });
  }, [view, rooms]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const payload = await fetchEventsList();
      if (cancelled) return;
      setEvents(payload.events);
      setEventsMeta(payload.meta);
      setEventsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    };
  }, []);

  function applyChestSnapshotFly(payload: ChestFlyPayload) {
    setSelectedId(null);
    setSelectedEventId(null);
    setEventStack(null);
    setSelectedLandmark(null);
    if (hasSaveSnapshotCoords(payload) && payload.lat != null && payload.lng != null) {
      focusSeq.current += 1;
      setFocusRequest({
        id: focusSeq.current,
        target: { lat: payload.lat, lng: payload.lng },
        zoom: Math.max(view.zoom, 15),
      });
    }
    setSnapshotNotice(payload);
    clearChestFly();
  }

  // Phase 6.3 / 7.4 — FOR YOU + 보물 상자 deep-links; preserve camera via view-session.
  useEffect(() => {
    const roomId = searchParams.get("room");
    const eventId = searchParams.get("event");
    const placeRaw = searchParams.get("place");
    if (!roomId && !eventId && !placeRaw) return;

    const key = roomId
      ? `room:${roomId}`
      : eventId
        ? `event:${eventId}`
        : `place:${placeRaw}`;
    if (deepLinkApplied.current === key) return;

    if (roomId) {
      const room = rooms.find((r) => r.id === roomId);
      if (!room) return;
      deepLinkApplied.current = key;
      setSnapshotNotice(null);
      setSelectedEventId(null);
      setEventStack(null);
      setSelectedLandmark(null);
      setSelectedId(room.id);
      focusSeq.current += 1;
      setFocusRequest({
        id: focusSeq.current,
        target: { lat: room.lat, lng: room.lng },
        zoom: Math.max(view.zoom, 15),
      });
      router.replace("/map", { scroll: false });
      return;
    }

    if (eventId) {
      // Wait until events feed finished (may be empty).
      if (!eventsLoaded) return;
      const event = events.find((e) => e.id === eventId);
      if (!event) {
        deepLinkApplied.current = key;
        const handoff = readChestFly();
        if (
          handoff &&
          handoff.item_kind === "event" &&
          handoff.canonical_key === eventId
        ) {
          applyChestSnapshotFly(handoff);
        } else {
          clearChestFly();
          showBanner("저장한 행사의 원본을 찾지 못했어요.", 4500);
        }
        router.replace("/map", { scroll: false });
        return;
      }
      deepLinkApplied.current = key;
      clearChestFly();
      setSnapshotNotice(null);
      setSelectedId(null);
      setEventStack(null);
      setSelectedLandmark(null);
      setSelectedEventId(event.id);
      if (
        event.coordsValidated &&
        typeof event.lat === "number" &&
        typeof event.lng === "number"
      ) {
        focusSeq.current += 1;
        setFocusRequest({
          id: focusSeq.current,
          target: { lat: event.lat, lng: event.lng },
          zoom: Math.max(view.zoom, 15),
        });
      }
      router.replace("/map", { scroll: false });
      return;
    }

    if (placeRaw) {
      const canonical = placeCanonicalKey(placeRaw);
      if (!canonical) {
        deepLinkApplied.current = key;
        clearChestFly();
        router.replace("/map", { scroll: false });
        return;
      }
      const geoId = canonical.slice("place:".length);
      let cancelled = false;
      void (async () => {
        const poi = await lookupKoreaPoi(geoId);
        if (cancelled) return;
        if (deepLinkApplied.current === key) return;
        deepLinkApplied.current = key;

        if (poi) {
          clearChestFly();
          setSnapshotNotice(null);
          setSelectedId(null);
          setSelectedEventId(null);
          setEventStack(null);
          setSelectedLandmark({
            id: geoId,
            name: poi.name,
            lat: poi.lat,
            lng: poi.lng,
            kind: poi.kind,
          });
          focusSeq.current += 1;
          setFocusRequest({
            id: focusSeq.current,
            target: { lat: poi.lat, lng: poi.lng },
            zoom: Math.max(view.zoom, 15),
          });
          router.replace("/map", { scroll: false });
          return;
        }

        const handoff = readChestFly();
        if (
          handoff &&
          handoff.item_kind === "place" &&
          handoff.canonical_key === canonical
        ) {
          applyChestSnapshotFly(handoff);
        } else {
          clearChestFly();
          showBanner("저장한 장소의 원본을 찾지 못했어요.", 4500);
        }
        router.replace("/map", { scroll: false });
      })();
      return () => {
        cancelled = true;
      };
    }
  }, [searchParams, rooms, events, eventsLoaded, view.zoom, router]);

  const selected = useMemo(
    () => rooms.find((room) => room.id === selectedId) ?? null,
    [rooms, selectedId],
  );

  const filteredEvents = useMemo(
    () => filterEvents(events, eventFilter),
    [events, eventFilter],
  );

  const eventItems = useMemo(
    () => layoutEventsForZoom(filteredEvents, view.zoom),
    [filteredEvents, view.zoom],
  );

  const selectedEvent = useMemo(
    () => events.find((event) => event.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );

  const showInterestStars = Boolean(
    userId && interestStarsOn && ownInterestSlugs && ownInterestSlugs.length > 0,
  );

  const interestMatchedRoomIds = useMemo(() => {
    const ids = new Set<string>();
    if (!showInterestStars || !ownInterestSlugs) return ids;
    for (const room of rooms) {
      if (matchInterests(ownInterestSlugs, room.interestSlugs).matched) {
        ids.add(room.id);
      }
    }
    return ids;
  }, [rooms, ownInterestSlugs, showInterestStars]);

  const interestMatchedEventIds = useMemo(() => {
    const ids = new Set<string>();
    if (!showInterestStars || !ownInterestSlugs) return ids;
    for (const event of events) {
      if (matchInterests(ownInterestSlugs, event.interestTags).matched) {
        ids.add(event.id);
      }
    }
    return ids;
  }, [events, ownInterestSlugs, showInterestStars]);

  const selectedRoomMatch = useMemo(() => {
    if (!selected || !showInterestStars) return null;
    return matchInterests(ownInterestSlugs, selected.interestSlugs);
  }, [selected, ownInterestSlugs, showInterestStars]);

  const selectedEventMatch = useMemo(() => {
    if (!selectedEvent || !showInterestStars) return null;
    return matchInterests(ownInterestSlugs, selectedEvent.interestTags);
  }, [selectedEvent, ownInterestSlugs, showInterestStars]);

  // Phase 7.3 — memory Set join only; zero saves DB on pan/zoom.
  const savedEventIds = useMemo(() => {
    const ids = new Set<string>();
    if (!ownSavedKeys) return ids;
    for (const key of ownSavedKeys) {
      if (key.startsWith("tourapi:") || key.startsWith("seoul:")) ids.add(key);
    }
    return ids;
  }, [ownSavedKeys]);

  const savedPlaceIds = useMemo(() => {
    const ids = new Set<string>();
    if (!ownSavedKeys) return ids;
    for (const key of ownSavedKeys) {
      if (!key.startsWith("place:")) continue;
      const ext = key.slice("place:".length);
      if (ext) ids.add(ext);
    }
    return ids;
  }, [ownSavedKeys]);

  const showSavedLegend = Boolean(userId && savesReady && ownSavedKeys);

  const eventsLastUpdatedLabel = formatSeoulTimestamp(
    eventsMeta?.lastUpdatedAt ?? null,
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
    setSelectedEventId(null);
    setEventStack(null);
    setSelectedLandmark(null);
    setSnapshotNotice(null);
    setDraftPick(null);
    setDraftPickLabel(null);
    setCreateOpen(true);
  }

  function handleSelectRoom(room: Room) {
    setSelectedEventId(null);
    setEventStack(null);
    setSelectedLandmark(null);
    setSnapshotNotice(null);
    setSelectedId(room.id);
  }

  function handleSelectEvent(event: IeumEventView) {
    setSelectedId(null);
    setEventStack(null);
    setSelectedLandmark(null);
    setSnapshotNotice(null);
    setSelectedEventId(event.id);
  }

  function handleSelectLandmark(landmark: LandmarkPreviewTarget) {
    setSelectedId(null);
    setSelectedEventId(null);
    setEventStack(null);
    setSnapshotNotice(null);
    setSelectedLandmark(landmark);
  }

  function handleEventItemClick(item: EventMapItem) {
    // Create-mode pick is handled inside map engines via onPick.
    if (item.kind === "cluster") {
      if (view.zoom + 0.35 < item.expandZoom) {
        setEventStack(null);
        setSnapshotNotice(null);
        requestFocus({ lat: item.lat, lng: item.lng }, item.expandZoom);
        return;
      }
      setSelectedId(null);
      setSelectedEventId(null);
      setSelectedLandmark(null);
      setSnapshotNotice(null);
      setEventStack({
        title: `이 일대 행사 ${item.count}건`,
        events: item.events,
      });
      return;
    }

    if (item.stack.length > 1) {
      setSelectedId(null);
      setSelectedEventId(null);
      setSelectedLandmark(null);
      setSnapshotNotice(null);
      setEventStack({
        title: `같은 장소 행사 ${item.stack.length}건`,
        events: item.stack,
      });
      return;
    }

    handleSelectEvent(item.event);
  }

  function closeCreate() {
    setCreateOpen(false);
    setDraftPick(null);
    setDraftPickLabel(null);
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
    markRoomDeleted(roomId);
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
    setUserLocation(result.position);
    setGeoStatus("ready");
    // Phase 9.1.2 — in create mode, current location also places the draft pin
    // (still adjustable by map tap; room is created only on form confirm).
    if (createOpen) {
      setDraftPick(result.position);
      setDraftPickLabel("현재 위치");
      setSearchHighlight(null);
    }
    requestFocus(result.position, Math.max(view.zoom, 15));
  }

  function handleSearchSelect(result: PlaceSearchResult) {
    const target = { lat: result.lat, lng: result.lng };
    const label = result.sublabel
      ? `${result.label} · ${result.sublabel}`
      : result.label;
    setSearchHighlight({ ...target, label });
    // Phase 9.1.2 — selecting a search hit flies the map and auto-places the
    // create pin when room-create is open (pin remains movable via map tap).
    if (createOpen) {
      setDraftPick(target);
      setDraftPickLabel(label);
    }
    requestFocus(target, Math.max(view.zoom, 15));
  }

  function handleSearchClear() {
    setSearchHighlight(null);
  }

  const mapSharedProps = {
    rooms,
    selectedId,
    onSelect: handleSelectRoom,
    pickMode: createOpen,
    draftPick,
    onPick: (pick: MapPick) => {
      setDraftPick(pick);
      // Manual map tap clears search address label (coords become source of truth).
      setDraftPickLabel(null);
    },
    initialView: view,
    onViewChange: handleViewChange,
    userLocation,
    searchHighlight,
    focusRequest,
    activeCounts,
    eventItems,
    selectedEventId,
    onEventItemClick: handleEventItemClick,
    interestMatchedRoomIds,
    interestMatchedEventIds,
    savedEventIds,
  };

  const mapLibreProps = {
    ...mapSharedProps,
    onLandmarkClick: handleSelectLandmark,
    savedPlaceIds,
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
        eventCount={filteredEvents.length}
        eventFilter={eventFilter}
        onEventFilterChange={setEventFilter}
        eventsLastUpdatedLabel={eventsLastUpdatedLabel}
        eventsStale={Boolean(eventsMeta?.stale)}
        eventsConfigured={Boolean(eventsMeta?.configured)}
        interestToggle={
          userId && interestsReady
            ? {
                on: interestStarsOn,
                onChange: setInterestStarsOn,
              }
            : null
        }
        showSavedLegend={showSavedLegend}
      />

      {createOpen ? (
        <div className="map-pick-banner" aria-live="polite">
          <span className="map-pick-banner__pixel">＋</span>
          {draftPick
            ? "핀을 다시 탭·검색·현재 위치로 조정할 수 있어요 · 확정은 「방 만들기」"
            : "주소·장소 검색 · 지도 탭 · 현재 위치로 핀을 놓으세요"}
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
            {...mapLibreProps}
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
          liveCount={activeCounts[selected.id] ?? 0}
          interestMatch={selectedRoomMatch}
          onClose={() => setSelectedId(null)}
          onDeleted={handleDeleted}
        />
      ) : null}

      {!createOpen && !selected && eventStack ? (
        <EventStackList
          title={eventStack.title}
          events={eventStack.events}
          onSelect={handleSelectEvent}
          onClose={() => setEventStack(null)}
        />
      ) : null}

      {!createOpen && !selected && !eventStack && !snapshotNotice && selectedEvent ? (
        <EventPreview
          key={selectedEvent.id}
          event={selectedEvent}
          meta={eventsMeta}
          interestMatch={selectedEventMatch}
          onClose={() => setSelectedEventId(null)}
        />
      ) : null}

      {!createOpen &&
      !selected &&
      !eventStack &&
      !selectedEvent &&
      !snapshotNotice &&
      selectedLandmark ? (
        <LandmarkPreview
          key={selectedLandmark.id}
          landmark={selectedLandmark}
          onClose={() => setSelectedLandmark(null)}
        />
      ) : null}

      {!createOpen &&
      !selected &&
      !eventStack &&
      !selectedEvent &&
      !selectedLandmark &&
      snapshotNotice ? (
        <SaveSnapshotNotice
          key={`snap-${snapshotNotice.canonical_key}`}
          payload={snapshotNotice}
          onClose={() => setSnapshotNotice(null)}
        />
      ) : null}

      <CreateRoomShell
        open={createOpen}
        draftPick={draftPick}
        draftPickLabel={draftPickLabel}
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
