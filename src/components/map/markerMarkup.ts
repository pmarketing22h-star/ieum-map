/**
 * Shared room-marker DOM contract for Leaflet DivIcon, Kakao CustomOverlay,
 * and MapLibre HTML Marker.
 *
 * Mint “active” glow: add `is-active` when real presence ≥ 1.
 * Do NOT drive from mock `occupantCount`.
 */

export function buildRoomMarkerInnerHtml(
  nameHtml: string,
  topicHtml: string,
  options?: { occupantBadge?: number },
): string {
  const badge =
    typeof options?.occupantBadge === "number" && options.occupantBadge >= 1
      ? (() => {
          const n = options.occupantBadge;
          const label = n > 99 ? "99+명" : `${n}명`;
          return `<span class="ieum-marker__badge" aria-label="${n}명 접속 중">${label}</span>`;
        })()
      : "";
  return `
      <div class="ieum-marker__building">
        <div class="ieum-marker__house" aria-hidden="true">
          <span class="ieum-marker__chimney"></span>
          <span class="ieum-marker__roof"></span>
          <span class="ieum-marker__wall">
            <span class="ieum-marker__window"></span>
            <span class="ieum-marker__door"></span>
          </span>
          ${badge}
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
  /** Real presence ≥ 1 only — never mock occupantCount. */
  active?: boolean;
}): string {
  const parts = ["ieum-marker"];
  if (options?.kakao) parts.push("ieum-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  if (options?.active) parts.push("is-active");
  return parts.join(" ");
}

/**
 * Phase 2.6 chat house ~72×86 (64–80px target band).
 * Anchor = house foot (horizontal center of sprite).
 */
export const ROOM_MARKER_ICON_SIZE: [number, number] = [340, 108];
export const ROOM_MARKER_ICON_ANCHOR: [number, number] = [36, 104];
/** Kakao CustomOverlay: house foot ≈ sprite center-x / icon width, bottom. */
export const ROOM_MARKER_KAKAO_X_ANCHOR = 36 / 340;
export const ROOM_MARKER_KAKAO_Y_ANCHOR = 1;
