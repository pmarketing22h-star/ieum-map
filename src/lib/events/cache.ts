/**
 * KV-free in-memory multi-source event snapshot cache (Vercel Hobby).
 *
 * Providers refresh independently. One failure does not wipe the other.
 * Clients hit IEUM /api/events (CDN cached) — never TourAPI/Seoul per pan/zoom.
 */

import { mergeEventSources } from "./merge";
import {
  fetchSeoulCulturalEvents,
  isSeoulApiConfigured,
} from "./seoul";
import { isMapVisible, toEventView } from "./status";
import {
  fetchTourFestivalDetail,
  fetchTourFestivals,
  isTourApiConfigured,
} from "./tourapi";
import type {
  EventDetailResponse,
  EventsCallCounts,
  EventsListResponse,
  EventsSnapshotMeta,
  EventsSourceFlags,
  IeumEvent,
  IeumEventView,
} from "./types";

const FRESH_TTL_MS = 3 * 60 * 60 * 1000; // 3h within 1–6h band
const STALE_MAX_MS = 24 * 60 * 60 * 1000;

interface Snapshot {
  events: IeumEvent[];
  fetchedAt: number;
  callCounts: EventsCallCounts;
  sourcesPresent: EventsSourceFlags;
  message?: string;
  partialFailure?: boolean;
}

let snapshot: Snapshot | null = null;
let inflight: Promise<Snapshot> | null = null;
const detailCache = new Map<string, { event: IeumEvent; fetchedAt: number }>();

function configuredFlags(): EventsSourceFlags {
  return {
    tourapi: isTourApiConfigured(),
    seoul: isSeoulApiConfigured(),
  };
}

function anyConfigured(flags: EventsSourceFlags): boolean {
  return flags.tourapi || flags.seoul;
}

function metaSource(
  flags: EventsSourceFlags,
  present: EventsSourceFlags,
): EventsSnapshotMeta["source"] {
  if (!anyConfigured(flags)) return "none";
  const hasTour = present.tourapi;
  const hasSeoul = present.seoul;
  if (hasTour && hasSeoul) return "mixed";
  if (hasTour) return "tourapi";
  if (hasSeoul) return "seoul";
  // Keys configured but both empty/failed this round.
  if (flags.tourapi && flags.seoul) return "mixed";
  if (flags.tourapi) return "tourapi";
  if (flags.seoul) return "seoul";
  return "none";
}

function metaFrom(
  snap: Snapshot | null,
  opts: {
    stale: boolean;
    configured: boolean;
    flags: EventsSourceFlags;
    message?: string;
  },
): EventsSnapshotMeta {
  const present = snap?.sourcesPresent ?? { tourapi: false, seoul: false };
  const callCounts = snap?.callCounts ?? { tourapi: 0, seoul: 0 };
  return {
    lastUpdatedAt: snap ? new Date(snap.fetchedAt).toISOString() : null,
    stale: opts.stale || Boolean(snap?.partialFailure),
    configured: opts.configured,
    source: metaSource(opts.flags, present),
    sources: {
      tourapi: opts.flags.tourapi,
      seoul: opts.flags.seoul,
    },
    callCount: callCounts.tourapi + callCounts.seoul,
    callCounts,
    message: opts.message ?? snap?.message,
  };
}

async function refreshSnapshot(): Promise<Snapshot> {
  const flags = configuredFlags();
  const callCounts: EventsCallCounts = { tourapi: 0, seoul: 0 };
  const messages: string[] = [];
  let tourEvents: IeumEvent[] = [];
  let seoulEvents: IeumEvent[] = [];
  let tourOk = false;
  let seoulOk = false;

  const tasks: Promise<void>[] = [];

  if (flags.tourapi) {
    tasks.push(
      (async () => {
        try {
          const result = await fetchTourFestivals();
          tourEvents = result.events;
          callCounts.tourapi = result.callCount;
          tourOk = true;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "TourAPI refresh failed";
          console.error("[ieum-events] TourAPI refresh failed:", message);
          messages.push(`TourAPI: ${message}`);
        }
      })(),
    );
  }

  if (flags.seoul) {
    tasks.push(
      (async () => {
        try {
          const result = await fetchSeoulCulturalEvents();
          seoulEvents = result.events;
          callCounts.seoul = result.callCount;
          seoulOk = true;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Seoul OpenAPI refresh failed";
          // Never log raw key — SeoulApiError already masks URLs.
          console.error("[ieum-events] Seoul refresh failed:", message);
          messages.push(`Seoul: ${message}`);
        }
      })(),
    );
  }

  await Promise.all(tasks);

  // On partial failure, keep previous events from the failed source if fresh-ish.
  if (!tourOk && flags.tourapi && snapshot) {
    tourEvents = snapshot.events.filter((e) => e.source === "tourapi");
  }
  if (!seoulOk && flags.seoul && snapshot) {
    seoulEvents = snapshot.events.filter((e) => e.source === "seoul");
  }

  const { events, droppedDuplicates } = mergeEventSources(
    tourEvents,
    seoulEvents,
  );

  if (droppedDuplicates > 0) {
    messages.push(`deduped ${droppedDuplicates}`);
  }

  const partialFailure =
    (flags.tourapi && !tourOk) || (flags.seoul && !seoulOk);

  const next: Snapshot = {
    events,
    fetchedAt: Date.now(),
    callCounts,
    sourcesPresent: {
      tourapi: tourEvents.length > 0,
      seoul: seoulEvents.length > 0,
    },
    message: messages.length ? messages.join(" · ") : undefined,
    partialFailure,
  };
  snapshot = next;
  return next;
}

async function getSnapshot(): Promise<{
  snap: Snapshot | null;
  stale: boolean;
  message?: string;
}> {
  const flags = configuredFlags();
  if (!anyConfigured(flags)) {
    return {
      snap: null,
      stale: false,
      message: "No event API keys configured",
    };
  }

  const now = Date.now();
  if (snapshot && now - snapshot.fetchedAt < FRESH_TTL_MS) {
    return { snap: snapshot, stale: Boolean(snapshot.partialFailure) };
  }

  if (!inflight) {
    inflight = refreshSnapshot().finally(() => {
      inflight = null;
    });
  }

  try {
    const snap = await inflight;
    return {
      snap,
      stale: Boolean(snap.partialFailure),
      message: snap.message,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Event refresh failed";
    console.error("[ieum-events] refresh failed:", message);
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
  const flags = configuredFlags();
  const configured = anyConfigured(flags);
  const { snap, stale, message } = await getSnapshot();
  if (!snap) {
    return {
      events: [],
      meta: metaFrom(null, {
        stale: false,
        configured,
        flags,
        message: message ?? (configured ? undefined : "Events unavailable"),
      }),
    };
  }
  return {
    events: toViews(snap.events, options?.mapOnly !== false),
    meta: metaFrom(snap, { stale, configured, flags, message }),
  };
}

export async function getCachedEventDetail(
  eventId: string,
): Promise<EventDetailResponse> {
  const flags = configuredFlags();
  const configured = anyConfigured(flags);
  const { snap, stale, message } = await getSnapshot();
  const listHit = snap?.events.find((e) => e.id === eventId) ?? null;

  if (!listHit) {
    return {
      event: null,
      meta: metaFrom(snap, {
        stale,
        configured,
        flags,
        message: message ?? "Event not found",
      }),
    };
  }

  // Seoul list rows already carry detail fields — no second upstream call.
  if (listHit.source === "seoul") {
    return {
      event: toEventView(applyStatus(listHit)),
      meta: metaFrom(snap, { stale, configured, flags }),
    };
  }

  const cachedDetail = detailCache.get(eventId);
  if (cachedDetail && Date.now() - cachedDetail.fetchedAt < FRESH_TTL_MS) {
    const merged = { ...listHit, ...pickEnrichment(cachedDetail.event) };
    return {
      event: toEventView(applyStatus(merged)),
      meta: metaFrom(snap, { stale, configured, flags }),
    };
  }

  if (!flags.tourapi || listHit.source !== "tourapi") {
    return {
      event: toEventView(applyStatus(listHit)),
      meta: metaFrom(snap, { stale, configured, flags }),
    };
  }

  try {
    const { event: detail } = await fetchTourFestivalDetail(listHit.sourceId);
    if (detail) {
      detailCache.set(eventId, { event: detail, fetchedAt: Date.now() });
      const merged = { ...listHit, ...pickEnrichment(detail) };
      if (!merged.startAt) merged.startAt = listHit.startAt;
      if (!merged.endAt) merged.endAt = listHit.endAt;
      if (!merged.coordsValidated && listHit.coordsValidated) {
        merged.lat = listHit.lat;
        merged.lng = listHit.lng;
        merged.coordsValidated = true;
      }
      return {
        event: toEventView(applyStatus(merged)),
        meta: metaFrom(snap, { stale, configured, flags }),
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
      flags,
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
    roadAddress: detail.roadAddress ?? null,
    jibunAddress: detail.jibunAddress ?? null,
    district: detail.district ?? null,
    // Re-tag when detail intro arrives (list rows may lack overview text).
    interestTags: detail.interestTags ?? [],
  };
}

/** Test helper — not used in production routes. */
export function __resetEventCacheForTests() {
  snapshot = null;
  inflight = null;
  detailCache.clear();
}
