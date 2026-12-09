import L from "leaflet";
import type { IeumEventView } from "@/lib/events/types";
import {
  buildClusterMarkerInnerHtml,
  buildEventMarkerInnerHtml,
  CLUSTER_MARKER_ICON_ANCHOR,
  CLUSTER_MARKER_ICON_SIZE,
  EVENT_MARKER_ICON_ANCHOR,
  EVENT_MARKER_ICON_SIZE,
  eventMarkerClassName,
  eventSubLabel,
} from "./eventMarkerMarkup";
import {
  buildRoomMarkerInnerHtml,
  CHIP_MARKER_ICON_ANCHOR,
  CHIP_MARKER_ICON_SIZE,
  ROOM_MARKER_ICON_ANCHOR,
  ROOM_MARKER_ICON_SIZE,
  USER_LOCATION_ICON_ANCHOR,
  USER_LOCATION_ICON_SIZE,
  roomMarkerClassName,
} from "./markerMarkup";

export {
  buildRoomMarkerInnerHtml,
  CHIP_MARKER_ICON_ANCHOR,
  CHIP_MARKER_ICON_SIZE,
  ROOM_MARKER_ICON_ANCHOR,
  ROOM_MARKER_ICON_SIZE,
  ROOM_MARKER_KAKAO_X_ANCHOR,
  ROOM_MARKER_KAKAO_Y_ANCHOR,
  USER_LOCATION_ICON_ANCHOR,
  USER_LOCATION_ICON_SIZE,
  roomMarkerClassName,
} from "./markerMarkup";

export function createRoomDivIcon(
  name: string,
  topic: string,
  options?: {
    selected?: boolean;
    active?: boolean;
    occupantBadge?: number;
    interestMatch?: boolean;
  },
): L.DivIcon {
  const safeName = escapeHtml(name);
  const safeTopic = escapeHtml(topic);
  const badge =
    typeof options?.occupantBadge === "number" && options.occupantBadge >= 1
      ? options.occupantBadge
      : undefined;

  return L.divIcon({
    className: roomMarkerClassName({
      selected: options?.selected,
      active: options?.active,
      interestMatch: options?.interestMatch,
    }),
    html: buildRoomMarkerInnerHtml(safeName, safeTopic, {
      occupantBadge: badge,
      interestMatch: options?.interestMatch,
    }),
    iconSize: ROOM_MARKER_ICON_SIZE,
    iconAnchor: ROOM_MARKER_ICON_ANCHOR,
    popupAnchor: [70, -40],
  });
}

export function createDraftDivIcon(): L.DivIcon {
  return L.divIcon({
    className: "ieum-marker ieum-marker--draft",
    html: `
      <div class="ieum-marker__pin ieum-marker__pin--draft">
        <span class="ieum-marker__glyph">＋</span>
        <div class="ieum-marker__label">
          <strong>새 방 위치</strong>
          <span>지도를 다시 탭하면 이동</span>
        </div>
      </div>
    `,
    iconSize: CHIP_MARKER_ICON_SIZE,
    iconAnchor: CHIP_MARKER_ICON_ANCHOR,
  });
}

/** Blue pulsing GPS marker — separate from room / draft pins. */
export function createUserLocationDivIcon(): L.DivIcon {
  return L.divIcon({
    className: "ieum-marker ieum-marker--user",
    html: `
      <div class="ieum-user-loc" aria-hidden="true">
        <span class="ieum-user-loc__pulse"></span>
        <span class="ieum-user-loc__dot"></span>
      </div>
    `,
    iconSize: USER_LOCATION_ICON_SIZE,
    iconAnchor: USER_LOCATION_ICON_ANCHOR,
  });
}

/** Search highlight pin — separate from room / draft / GPS. */
export function createSearchResultDivIcon(label: string): L.DivIcon {
  const safeLabel = escapeHtml(label);
  return L.divIcon({
    className: "ieum-marker ieum-marker--search",
    html: `
      <div class="ieum-marker__pin ieum-marker__pin--search">
        <span class="ieum-marker__glyph">◎</span>
        <div class="ieum-marker__label">
          <strong>${safeLabel}</strong>
          <span>검색 결과</span>
        </div>
      </div>
    `,
    iconSize: CHIP_MARKER_ICON_SIZE,
    iconAnchor: CHIP_MARKER_ICON_ANCHOR,
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function createEventDivIcon(
  view: IeumEventView,
  options?: {
    selected?: boolean;
    stackCount?: number;
    zoom?: number;
    interestMatch?: boolean;
    saved?: boolean;
  },
): L.DivIcon {
  const stackCount = options?.stackCount ?? 1;
  return L.divIcon({
    className: eventMarkerClassName({
      selected: options?.selected,
      calendarState: view.calendarState,
      stackCount,
      zoom: options?.zoom,
      interestMatch: options?.interestMatch,
      saved: options?.saved,
    }),
    html: buildEventMarkerInnerHtml(
      escapeHtml(view.title),
      escapeHtml(eventSubLabel(view)),
      view,
      {
        stackCount,
        interestMatch: options?.interestMatch,
        saved: options?.saved,
      },
    ),
    iconSize: EVENT_MARKER_ICON_SIZE,
    iconAnchor: EVENT_MARKER_ICON_ANCHOR,
    popupAnchor: [40, -36],
  });
}

export function createClusterDivIcon(count: number): L.DivIcon {
  return L.divIcon({
    className: "ieum-event-marker ieum-event-marker--cluster",
    html: buildClusterMarkerInnerHtml(count),
    iconSize: CLUSTER_MARKER_ICON_SIZE,
    iconAnchor: CLUSTER_MARKER_ICON_ANCHOR,
  });
}
