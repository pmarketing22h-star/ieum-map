/**
 * Phase 4.1–4.3 — ORIGINAL CSS pixel event sprites.
 * Types: tent / stage / theater / gallery / hall / culture.
 * Never copy Stardew assets. No popup sprite until a legal source exists.
 * Phase 4.2: ~25% smaller sprites; labels hidden unless hover/selected.
 */

import type { EventCalendarState, EventType, IeumEventView } from "@/lib/events/types";

/** Compact hit box for ~40px sprite + optional label. */
export const EVENT_MARKER_ICON_SIZE: [number, number] = [148, 72];
export const EVENT_MARKER_ICON_ANCHOR: [number, number] = [20, 64];
export const EVENT_MARKER_KAKAO_X_ANCHOR = 20 / 148;
export const EVENT_MARKER_KAKAO_Y_ANCHOR = 1;

export const CLUSTER_MARKER_ICON_SIZE: [number, number] = [56, 56];
export const CLUSTER_MARKER_ICON_ANCHOR: [number, number] = [28, 28];

function spriteClass(type: EventType): string {
  switch (type) {
    case "concert":
      return "ieum-event-sprite--stage";
    case "performance":
      return "ieum-event-sprite--theater";
    case "exhibition":
      return "ieum-event-sprite--gallery";
    case "culture":
      return "ieum-event-sprite--culture";
    case "other":
      return "ieum-event-sprite--hall";
    case "festival":
    default:
      return "ieum-event-sprite--tent";
  }
}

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
}): string {
  const parts = ["ieum-event-marker"];
  if (options?.kakao) parts.push("ieum-event-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  if (options?.calendarState === "ongoing" || options?.calendarState === "ends_today") {
    parts.push("is-ongoing");
  }
  if ((options?.stackCount ?? 1) > 1) parts.push("is-stack");
  return parts.join(" ");
}

export function buildEventMarkerInnerHtml(
  titleHtml: string,
  subHtml: string,
  view: IeumEventView,
  options?: { stackCount?: number },
): string {
  const sprite = spriteClass(view.type);
  const stackCount = options?.stackCount ?? 1;
  const stackBadge =
    stackCount > 1
      ? `<span class="ieum-event-marker__stack" aria-hidden="true">${stackCount}</span>`
      : "";
  return `
    <div class="ieum-event-marker__body">
      <div class="ieum-event-sprite ${sprite}" aria-hidden="true">
        <span class="ieum-event-sprite__shadow"></span>
        <span class="ieum-event-sprite__art"></span>
        ${badgeHtml(view)}
        ${stackBadge}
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
