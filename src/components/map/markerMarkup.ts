/**
 * Shared room-marker DOM contract for Leaflet DivIcon, Kakao CustomOverlay,
 * and MapLibre HTML Marker.
 *
 * Future mint “active” glow: add `is-active` when real presence exists.
 * Do NOT drive from mock `occupantCount` — hook only.
 */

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
  /** Reserved for future real presence — never set from mock occupantCount. */
  active?: boolean;
}): string {
  const parts = ["ieum-marker"];
  if (options?.kakao) parts.push("ieum-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  if (options?.active) parts.push("is-active");
  return parts.join(" ");
}

/**
 * Phase 2 ~1.5× house vs Phase 1 (28×34 → 42×51).
 * Anchor = house foot (horizontal center of sprite).
 */
export const ROOM_MARKER_ICON_SIZE: [number, number] = [220, 64];
export const ROOM_MARKER_ICON_ANCHOR: [number, number] = [21, 62];
/** Kakao CustomOverlay: house foot ≈ sprite center-x / icon width, bottom. */
export const ROOM_MARKER_KAKAO_X_ANCHOR = 21 / 220;
export const ROOM_MARKER_KAKAO_Y_ANCHOR = 1;
