import type { IeumEventView } from "./types";

/**
 * Zoom density / collision — hide lower-priority markers that collide in
 * screen-approx degrees. Never moves lat/lng.
 */
function priority(v: IeumEventView): number {
  if (v.calendarState === "ends_today") return 100;
  if (v.calendarState === "ongoing") return 90;
  if (v.calendarState === "upcoming") {
    if (v.dDay === null) return 50;
    return Math.max(10, 80 - v.dDay);
  }
  return 0;
}

/** Rough degrees for ~px collision at given zoom (Web Mercator-ish). */
function collideDegrees(zoom: number): number {
  if (zoom <= 9) return 0.45;
  if (zoom <= 10) return 0.22;
  if (zoom <= 11) return 0.12;
  if (zoom <= 12) return 0.06;
  if (zoom <= 13) return 0.03;
  return 0.012;
}

export function thinEventsForZoom(
  events: IeumEventView[],
  zoom: number,
): IeumEventView[] {
  if (zoom >= 14) return events;

  const maxCount =
    zoom <= 9 ? 40 : zoom <= 10 ? 70 : zoom <= 11 ? 110 : zoom <= 12 ? 160 : 220;

  const sorted = [...events].sort((a, b) => priority(b) - priority(a));
  const kept: IeumEventView[] = [];
  const radius = collideDegrees(zoom);

  for (const event of sorted) {
    if (kept.length >= maxCount) break;
    const lat = event.lat!;
    const lng = event.lng!;
    const hits = kept.some((other) => {
      const dLat = Math.abs(other.lat! - lat);
      const dLng = Math.abs(other.lng! - lng);
      return dLat < radius && dLng < radius;
    });
    if (!hits) kept.push(event);
  }

  return kept;
}
