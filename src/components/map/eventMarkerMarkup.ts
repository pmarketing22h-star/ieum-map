/**
 * Phase 4.6 R1 — ORIGINAL cozy free-standing pixel event objects (CSS).
 * On-map sprites (5 filter chips): tent / mic / masks / frame / gift.
 * API EventType stays detailed; display collapses via eventSpriteModifier.
 * No square signboard — object silhouette IS the marker (frame keeps own rect).
 * Never copy Stardew assets. No emoji / circular pins / simple vector pins.
 * Labels hidden unless hover/selected (mobile: tap detail).
 * Object = kind; glow = state (gold ongoing; mint stays on chat-room houses;
 * purple interest stars Phase 6.2 — additive, never overwrites gold;
 * pink save heart Phase 7.3 — top-right badge, never recolors object).
 * Status badges: high zoom or selected only; clear gap above object.
 */

import { eventSpriteModifier } from "@/lib/events/classify";
import type { EventCalendarState, IeumEventView } from "@/lib/events/types";
import { buildInterestStarsHtml } from "./interestStarMarkup";
import { buildSaveHeartHtml } from "./saveHeartMarkup";

/**
 * Hit box: large enough for click/tap, visually transparent.
 * Extra top room for status badge gap above free-standing object.
 * Anchor stays on object foot (coords unchanged in spirit).
 */
export const EVENT_MARKER_ICON_SIZE: [number, number] = [148, 84];
export const EVENT_MARKER_ICON_ANCHOR: [number, number] = [20, 76];
export const EVENT_MARKER_KAKAO_X_ANCHOR = 20 / 148;
export const EVENT_MARKER_KAKAO_Y_ANCHOR = 1;

export const CLUSTER_MARKER_ICON_SIZE: [number, number] = [56, 56];
export const CLUSTER_MARKER_ICON_ANCHOR: [number, number] = [28, 28];

function badgeHtml(view: IeumEventView): string {
  if (view.calendarState === "ends_today") {
    return `<span class="ieum-event-marker__badge ieum-event-marker__badge--ends">오늘 종료</span>`;
  }
  if (view.calendarState === "upcoming" && view.dDay !== null) {
    const label = view.dDay === 0 ? "D-DAY" : `D-${view.dDay}`;
    return `<span class="ieum-event-marker__badge ieum-event-marker__badge--dday">${label}</span>`;
  }
  if (view.calendarState === "ongoing") {
    return `<span class="ieum-event-marker__badge ieum-event-marker__badge--live">진행중</span>`;
  }
  return "";
}

export function eventMarkerClassName(options?: {
  selected?: boolean;
  calendarState?: EventCalendarState;
  kakao?: boolean;
  stackCount?: number;
  /** Map zoom for mid/high crispness. */
  zoom?: number;
  /** Phase 6.2 — member interest match (additive to gold). */
  interestMatch?: boolean;
  /** Phase 7.3 — member save (pink heart; additive, no object recolor). */
  saved?: boolean;
}): string {
  const parts = ["ieum-event-marker"];
  if (options?.kakao) parts.push("ieum-event-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  if (options?.calendarState === "ongoing" || options?.calendarState === "ends_today") {
    parts.push("is-ongoing");
  }
  if (options?.interestMatch) parts.push("is-interest");
  if (options?.saved) parts.push("is-saved");
  if ((options?.stackCount ?? 1) > 1) parts.push("is-stack");
  const zoom = options?.zoom;
  if (typeof zoom === "number") {
    if (zoom >= 16) parts.push("is-zoom-high");
    else if (zoom >= 14) parts.push("is-zoom-mid");
  }
  return parts.join(" ");
}

export function buildEventMarkerInnerHtml(
  titleHtml: string,
  subHtml: string,
  view: IeumEventView,
  options?: { stackCount?: number; interestMatch?: boolean; saved?: boolean },
): string {
  const sprite = eventSpriteModifier(view.type);
  const stackCount = options?.stackCount ?? 1;
  const stackBadge =
    stackCount > 1
      ? `<span class="ieum-event-marker__stack" aria-hidden="true">${stackCount}</span>`
      : "";
  // Stars / hearts only on single / stack-head markers — never inside cluster bubbles.
  const stars = options?.interestMatch ? buildInterestStarsHtml() : "";
  const heart = options?.saved ? buildSaveHeartHtml() : "";
  return `
    <div class="ieum-event-marker__body">
      <div class="ieum-event-sprite ieum-event-sprite--${sprite}" aria-hidden="true">
        <span class="ieum-event-sprite__shadow"></span>
        <span class="ieum-event-sprite__art"></span>
        ${badgeHtml(view)}
        ${stackBadge}
        ${stars}
        ${heart}
      </div>
      <div class="ieum-event-marker__label">
        <strong>${titleHtml}</strong>
        <span>${subHtml}</span>
      </div>
    </div>
  `;
}

export function buildClusterMarkerInnerHtml(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
  return `
    <div class="ieum-event-cluster" aria-hidden="true">
      <span class="ieum-event-cluster__ring"></span>
      <span class="ieum-event-cluster__core">
        <span class="ieum-event-cluster__count">${safe}</span>
        <span class="ieum-event-cluster__unit">행사</span>
      </span>
    </div>
  `;
}

export function eventSubLabel(view: IeumEventView): string {
  if (view.calendarState === "ends_today") return "오늘까지";
  if (view.calendarState === "ongoing") return "진행 중";
  if (view.calendarState === "upcoming" && view.dDay !== null) {
    return view.dDay === 0 ? "오늘 시작" : `${view.dDay}일 후`;
  }
  return view.startAt;
}
