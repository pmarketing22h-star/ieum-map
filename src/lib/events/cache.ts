/**
 * KV-free in-memory TourAPI snapshot cache for Vercel Hobby.
 *
 * Concurrent serverless note:
 * Each warm instance keeps its own Map. Cold starts may each refresh TourAPI
 * until warm. Keep MAX_LIST_PAGES low + TTL ≥ 3h so N instances × pages/day
 * stays under the free 1,000/day ceiling. Response Cache-Control also helps
 * the CDN edge absorb client traffic so handlers are not hit every pan.
 */

import {
  fetchTourFestivalDetail,
  fetchTourFestivals,
  isTourApiConfigured,
} from "./tourapi";
import { isMapVisible, toEventView } from "./status";
import type {
  EventDetailResponse,
  EventsListResponse,
  EventsSnapshotMeta,
  IeumEvent,
  IeumEventView,
} from "./types";

const FRESH_TTL_MS = 3 * 60 * 60 * 1000; // 3h within 1–6h band
const STALE_MAX_MS = 24 * 60 * 60 * 1000; // serve stale up to 24h

interface Snapshot {
  events: IeumEvent[];
  fetchedAt: number;
  callCount: number;
}

let snapshot: Snapshot | null = null;
let inflight: Promise<Snapshot> | null = null;
const detailCache = new Map<string, { event: IeumEvent; fetchedAt: number }>();

function metaFrom(
  snap: Snapshot | null,
  opts: { stale: boolean; configured: boolean; message?: string },
): EventsSnapshotMeta {
  return {
    lastUpdatedAt: snap ? new Date(snap.fetchedAt).toISOString() : null,
    stale: opts.stale,
    configured: opts.configured,
    source: opts.configured ? "tourapi" : "none",
    callCount: snap?.callCount ?? 0,
    message: opts.message,
  };
}

async function refreshSnapshot(): Promise<Snapshot> {
  const result = await fetchTourFestivals();
  const next: Snapshot = {
    events: result.events,
    fetchedAt: Date.now(),
    callCount: result.callCount,
  };
  snapshot = next;
  return next;
}

async function getSnapshot(): Promise<{
  snap: Snapshot | null;
  stale: boolean;
  message?: string;
}> {
  if (!isTourApiConfigured()) {
    return { snap: null, stale: false, message: "TOUR_API_SERVICE_KEY not set" };
  }

  const now = Date.now();
  if (snapshot && now - snapshot.fetchedAt < FRESH_TTL_MS) {
    return { snap: snapshot, stale: false };
  }

  if (!inflight) {
    inflight = refreshSnapshot().finally(() => {
      inflight = null;
    });
  }

  try {
    const snap = await inflight;
    return { snap, stale: false };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "TourAPI refresh failed";
    // Never log secrets — message from TourAPI errors is safe.
    console.error("[ieum-events] TourAPI refresh failed:", message);
    if (snapshot && now - snapshot.fetchedAt < STALE_MAX_MS) {
      return { snap: snapshot, stale: true, message };
    }
    return { snap: snapshot, stale: true, message };
  }
}

function applyStatus(event: IeumEvent): IeumEvent {
  const view = toEventView(event);
  if (view.calendarState === "ended") {
    return { ...event, status: "ended" };
  }
  if (view.calendarState === "upcoming") {
    return { ...event, status: "scheduled" };
  }
  return { ...event, status: "ongoing" };
}

function toViews(events: IeumEvent[], mapOnly: boolean): IeumEventView[] {
  const views = events.map((e) => toEventView(applyStatus(e)));
  const filtered = mapOnly ? views.filter(isMapVisible) : views;
  // Stable sort: ongoing/ends_today first, then soonest start.
  const rank = (v: IeumEventView) => {
    if (v.calendarState === "ends_today") return 0;
    if (v.calendarState === "ongoing") return 1;
    if (v.calendarState === "upcoming") return 2;
    return 3;
  };
  return filtered.sort((a, b) => {
    const rd = rank(a) - rank(b);
    if (rd !== 0) return rd;
    return a.startAt.localeCompare(b.startAt) || a.title.localeCompare(b.title);
  });
}

export async function listCachedEvents(options?: {
  mapOnly?: boolean;
}): Promise<EventsListResponse> {
  const configured = isTourApiConfigured();
  const { snap, stale, message } = await getSnapshot();
  if (!snap) {
    return {
      events: [],
      meta: metaFrom(null, {
        stale: false,
        configured,
        message: message ?? (configured ? undefined : "Events unavailable"),
      }),
    };
  }
  return {
    events: toViews(snap.events, options?.mapOnly !== false),
    meta: metaFrom(snap, { stale, configured, message }),
  };
}

export async function getCachedEventDetail(
  eventId: string,
): Promise<EventDetailResponse> {
  const configured = isTourApiConfigured();
  const { snap, stale, message } = await getSnapshot();
  const listHit = snap?.events.find((e) => e.id === eventId) ?? null;

  if (!listHit) {
    return {
      event: null,
      meta: metaFrom(snap, {
        stale,
        configured,
        message: message ?? "Event not found",
      }),
    };
  }

  const cachedDetail = detailCache.get(eventId);
  if (cachedDetail && Date.now() - cachedDetail.fetchedAt < FRESH_TTL_MS) {
    const merged = { ...listHit, ...pickEnrichment(cachedDetail.event) };
    return {
      event: toEventView(applyStatus(merged)),
      meta: metaFrom(snap, { stale, configured }),
    };
  }

  if (!configured) {
    return {
      event: toEventView(applyStatus(listHit)),
      meta: metaFrom(snap, { stale, configured }),
    };
  }

  try {
    const { event: detail } = await fetchTourFestivalDetail(listHit.sourceId);
    if (detail) {
      detailCache.set(eventId, { event: detail, fetchedAt: Date.now() });
      const merged = { ...listHit, ...pickEnrichment(detail) };
      // Preserve list dates if detail omitted them.
      if (!merged.startAt) merged.startAt = listHit.startAt;
      if (!merged.endAt) merged.endAt = listHit.endAt;
      if (!merged.coordsValidated && listHit.coordsValidated) {
        merged.lat = listHit.lat;
        merged.lng = listHit.lng;
        merged.coordsValidated = true;
      }
      return {
        event: toEventView(applyStatus(merged)),
        meta: metaFrom(snap, { stale, configured }),
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "detail failed";
    console.error("[ieum-events] detail enrich failed:", msg);
  }

  return {
    event: toEventView(applyStatus(listHit)),
    meta: metaFrom(snap, {
      stale: true,
      configured,
      message: message ?? "Showing list fields only",
    }),
  };
}

function pickEnrichment(detail: IeumEvent): Partial<IeumEvent> {
  return {
    intro: detail.intro ?? null,
    homepageUrl: detail.homepageUrl ?? null,
    hours: detail.hours ?? null,
    hoursKnown: detail.hoursKnown,
    fee: detail.fee ?? null,
    imageUrl: detail.imageUrl ?? null,
    imageLicense: detail.imageLicense ?? null,
    venue: detail.venue ?? null,
    address: detail.address ?? null,
  };
}

/** Test helper — not used in production routes. */
export function __resetEventCacheForTests() {
  snapshot = null;
  inflight = null;
  detailCache.clear();
}
