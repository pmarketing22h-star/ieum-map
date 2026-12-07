"use client";

import type {
  EventDetailResponse,
  EventsListResponse,
  IeumEventView,
} from "./types";

const EMPTY: EventsListResponse = {
  events: [],
  meta: {
    lastUpdatedAt: null,
    stale: false,
    configured: false,
    source: "none",
    sources: { tourapi: false, seoul: false },
    callCount: 0,
    callCounts: { tourapi: 0, seoul: 0 },
  },
};

export async function fetchEventsList(): Promise<EventsListResponse> {
  try {
    const res = await fetch("/api/events", {
      method: "GET",
      headers: { Accept: "application/json" },
      // Prefer CDN/browser cache; server owns TourAPI TTL.
      cache: "default",
    });
    if (!res.ok) return EMPTY;
    const data = (await res.json()) as EventsListResponse;
    if (!Array.isArray(data.events)) return EMPTY;
    return data;
  } catch {
    return EMPTY;
  }
}

export async function fetchEventDetail(
  eventId: string,
): Promise<IeumEventView | null> {
  try {
    const res = await fetch(`/api/events/${encodeURIComponent(eventId)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "default",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as EventDetailResponse;
    return data.event ?? null;
  } catch {
    return null;
  }
}
