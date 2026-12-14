import type { IeumEventView } from "./types";

/**
 * Phase 4.2 — zoom density + clustering.
 * Never drops TourAPI rows: clusters keep every event accessible via zoom/list.
 * Never moves lat/lng of real events.
 */

export type EventMapItem =
  | {
      kind: "event";
      id: string;
      lat: number;
      lng: number;
      event: IeumEventView;
      /** Same-spot siblings (includes primary). Length > 1 → list on click. */
      stack: IeumEventView[];
    }
  | {
      kind: "cluster";
      id: string;
      lat: number;
      lng: number;
      count: number;
      events: IeumEventView[];
      /** Target zoom that should expand this cluster. */
      expandZoom: number;
    };

function priority(v: IeumEventView): number {
  if (v.calendarState === "ends_today") return 100;
  if (v.calendarState === "ongoing") return 90;
  if (v.calendarState === "upcoming") {
    if (v.dDay === null) return 50;
    return Math.max(10, 80 - v.dDay);
  }
  return 0;
}

/** Rough degrees for ~px clustering at given zoom (Web Mercator-ish). */
function clusterDegrees(zoom: number): number {
  if (zoom <= 9) return 0.5;
  if (zoom <= 10) return 0.26;
  if (zoom <= 11) return 0.14;
  if (zoom <= 12) return 0.07;
  if (zoom <= 13) return 0.035;
  return 0.014;
}

/** Same-venue / stacked coords (~5–8 m). */
const SAME_SPOT_DEG = 0.00007;

type SpotGroup = {
  lat: number;
  lng: number;
  events: IeumEventView[];
};

function withCoords(events: IeumEventView[]): IeumEventView[] {
  return events.filter(
    (event) =>
      event.lat !== null &&
      event.lng !== null &&
      event.coordsValidated,
  );
}

function groupSameSpot(events: IeumEventView[]): SpotGroup[] {
  const sorted = [...events].sort((a, b) => priority(b) - priority(a));
  const groups: SpotGroup[] = [];

  for (const event of sorted) {
    const lat = event.lat!;
    const lng = event.lng!;
    const hit = groups.find((group) => {
      return (
        Math.abs(group.lat - lat) < SAME_SPOT_DEG &&
        Math.abs(group.lng - lng) < SAME_SPOT_DEG
      );
    });
    if (hit) {
      hit.events.push(event);
      continue;
    }
    groups.push({ lat, lng, events: [event] });
  }
  return groups;
}

function expandZoomFor(zoom: number): number {
  if (zoom <= 9) return 11;
  if (zoom <= 10) return 12;
  if (zoom <= 11) return 13;
  if (zoom <= 12) return 14;
  return Math.min(16, zoom + 1.5);
}

/**
 * Layout markers for the current zoom.
 * - zoom ≥ 14: individual (or same-spot stack) markers — no geographic clusters
 * - zoom < 14: nearby spots collapse into count clusters
 */
export function layoutEventsForZoom(
  events: IeumEventView[],
  zoom: number,
): EventMapItem[] {
  const spots = groupSameSpot(withCoords(events));
  if (spots.length === 0) return [];

  if (zoom >= 14) {
    return spots.map((spot) => {
      const primary = spot.events[0]!;
      return {
        kind: "event" as const,
        id: `event:${primary.id}`,
        lat: spot.lat,
        lng: spot.lng,
        event: primary,
        stack: spot.events,
      };
    });
  }

  const radius = clusterDegrees(zoom);
  const buckets: SpotGroup[][] = [];

  for (const spot of spots) {
    const bucket = buckets.find((group) => {
      const seed = group[0]!;
      return (
        Math.abs(seed.lat - spot.lat) < radius &&
        Math.abs(seed.lng - spot.lng) < radius
      );
    });
    if (bucket) {
      bucket.push(spot);
    } else {
      buckets.push([spot]);
    }
  }

  const items: EventMapItem[] = [];
  let clusterIndex = 0;

  for (const bucket of buckets) {
    const flat = bucket.flatMap((spot) => spot.events);
    flat.sort((a, b) => priority(b) - priority(a));

    if (bucket.length === 1 && flat.length >= 1) {
      const spot = bucket[0]!;
      const primary = flat[0]!;
      items.push({
        kind: "event",
        id: `event:${primary.id}`,
        lat: spot.lat,
        lng: spot.lng,
        event: primary,
        stack: flat,
      });
      continue;
    }

    const lat =
      bucket.reduce((sum, spot) => sum + spot.lat, 0) / bucket.length;
    const lng =
      bucket.reduce((sum, spot) => sum + spot.lng, 0) / bucket.length;
    clusterIndex += 1;
    items.push({
      kind: "cluster",
      id: `cluster:${zoom}:${clusterIndex}:${flat[0]!.id}`,
      lat,
      lng,
      count: flat.length,
      events: flat,
      expandZoom: expandZoomFor(zoom),
    });
  }

  return items;
}

/** @deprecated Prefer layoutEventsForZoom — kept for any stray imports. */
export function thinEventsForZoom(
  events: IeumEventView[],
  zoom: number,
): IeumEventView[] {
  const items = layoutEventsForZoom(events, zoom);
  const out: IeumEventView[] = [];
  for (const item of items) {
    if (item.kind === "event") out.push(...item.stack);
    else out.push(...item.events);
  }
  return out;
}
