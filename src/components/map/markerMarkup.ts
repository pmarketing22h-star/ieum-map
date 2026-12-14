/**
 * Shared room-marker DOM contract for Leaflet DivIcon, Kakao CustomOverlay,
 * and MapLibre HTML Marker.
 *
 * Mint “active” glow: add `is-active` when real presence ≥ 1.
 * Phase 10.5: glow follows chimney/roof/wall silhouette (CSS drop-shadow),
 * not rectangular house bounds; badge + nameplate stay ungloed.
 * Purple interest: add `is-interest` when member ∩ room tags (Phase 6.2).
 * Combinations keep BOTH (mint + purple). Do NOT drive from mock occupantCount.
 */

import { buildInterestStarsHtml } from "./interestStarMarkup";

export function buildRoomMarkerInnerHtml(
  nameHtml: string,
  topicHtml: string,
  options?: { occupantBadge?: number; interestMatch?: boolean },
): string {
  const badge =
    typeof options?.occupantBadge === "number" && options.occupantBadge >= 1
      ? (() => {
          const n = options.occupantBadge;
          const label = n > 99 ? "99+명" : `${n}명`;
          return `<span class="ieum-marker__badge" aria-label="${n}명 접속 중">${label}</span>`;
        })()
      : "";
  const stars = options?.interestMatch ? buildInterestStarsHtml() : "";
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
          ${stars}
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
  /** Phase 6.2 — member interest match (additive to mint). */
  interestMatch?: boolean;
}): string {
  const parts = ["ieum-marker"];
  if (options?.kakao) parts.push("ieum-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  if (options?.active) parts.push("is-active");
  if (options?.interestMatch) parts.push("is-interest");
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

/**
 * Draft / search chip pins (not the house sprite).
 * Anchor = near left-bottom of the chip (Leaflet DivIcon contract).
 * MapLibre HTML markers must use the same px offsets — using
 * ROOM_MARKER_ICON_ANCHOR for these chips shifts the tip vs the stored lat/lng.
 */
export const CHIP_MARKER_ICON_SIZE: [number, number] = [180, 54];
export const CHIP_MARKER_ICON_ANCHOR: [number, number] = [20, 48];

/** GPS pulse — center of the 28×28 hit box. */
export const USER_LOCATION_ICON_SIZE: [number, number] = [28, 28];
export const USER_LOCATION_ICON_ANCHOR: [number, number] = [14, 14];
