/**
 * Phase 4.1 — ORIGINAL CSS pixel event sprites (festival tent, stage, theater, gallery).
 * Never copy Stardew assets. No popup sprite until a legal source exists.
 */

import type { EventCalendarState, EventType, IeumEventView } from "@/lib/events/types";

export const EVENT_MARKER_ICON_SIZE: [number, number] = [200, 96];
export const EVENT_MARKER_ICON_ANCHOR: [number, number] = [28, 88];
export const EVENT_MARKER_KAKAO_X_ANCHOR = 28 / 200;
export const EVENT_MARKER_KAKAO_Y_ANCHOR = 1;

function spriteClass(type: EventType): string {
  switch (type) {
    case "concert":
      return "ieum-event-sprite--stage";
    case "performance":
      return "ieum-event-sprite--theater";
    case "exhibition":
      return "ieum-event-sprite--gallery";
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
}): string {
  const parts = ["ieum-event-marker"];
  if (options?.kakao) parts.push("ieum-event-marker--kakao");
  if (options?.selected) parts.push("is-selected");
  if (options?.calendarState === "ongoing" || options?.calendarState === "ends_today") {
    parts.push("is-ongoing");
  }
  return parts.join(" ");
}

export function buildEventMarkerInnerHtml(
  titleHtml: string,
  subHtml: string,
  view: IeumEventView,
): string {
  const sprite = spriteClass(view.type);
  return `
    <div class="ieum-event-marker__body">
      <div class="ieum-event-sprite ${sprite}" aria-hidden="true">
        <span class="ieum-event-sprite__shadow"></span>
        <span class="ieum-event-sprite__art"></span>
        ${badgeHtml(view)}
      </div>
      <div class="ieum-event-marker__label">
        <strong>${titleHtml}</strong>
        <span>${subHtml}</span>
      </div>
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
