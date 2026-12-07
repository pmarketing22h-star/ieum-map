/** Shared room-marker DOM contract for Leaflet DivIcon + Kakao CustomOverlay. */

export function buildRoomMarkerInnerHtml(
  nameHtml: string,
  topicHtml: string,
): string {
  return `
      <div class="ieum-marker__building">
        <div class="ieum-marker__house" aria-hidden="true">
          <span class="ieum-marker__chimney"></span>
          <span class="ieum-marker__roof"></span>
          <span class="ieum-marker__wall">
            <span class="ieum-marker__window"></span>
            <span class="ieum-marker__door"></span>
          </span>
        </div>
        <div class="ieum-marker__label">
          <strong>${nameHtml}</strong>
          <span>${topicHtml}</span>
        </div>
      </div>
    `;
}

export function roomMarkerClassName(options?: {
  selected?: boolean;
  kakao?: boolean;
}): string {
  const parts = ["ieum-marker"];
  if (options?.kakao) parts.push("ieum-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  return parts.join(" ");
}

/** Foot of the house sprite — keep Leaflet + Kakao anchors aligned. */
export const ROOM_MARKER_ICON_SIZE: [number, number] = [168, 48];
export const ROOM_MARKER_ICON_ANCHOR: [number, number] = [14, 46];
/** Kakao CustomOverlay: house foot ≈ left of building, bottom. */
export const ROOM_MARKER_KAKAO_X_ANCHOR = 0.083;
export const ROOM_MARKER_KAKAO_Y_ANCHOR = 1;
