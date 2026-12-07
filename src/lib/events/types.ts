/**
 * Phase 4.1 — Live Event World common model (TourAPI slice).
 * Only fields backed by a provider; no fabricated metrics.
 */

export type EventSource = "tourapi";

/** TourAPI festivals default to festival; never invent popup without a legal source. */
export type EventType =
  | "festival"
  | "concert"
  | "performance"
  | "exhibition"
  | "other";

export type EventStatus =
  | "scheduled"
  | "ongoing"
  | "ended"
  | "cancelled"
  | "pending";

/** Derived in Asia/Seoul against calendar dates. */
export type EventCalendarState =
  | "upcoming"
  | "ongoing"
  | "ends_today"
  | "ended";

export type OpenNowState = "true" | "false" | "unknown";

export interface IeumEvent {
  id: string;
  title: string;
  type: EventType;
  intro: string | null;
  venue: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  coordsValidated: boolean;
  /** ISO calendar date YYYY-MM-DD (Asia/Seoul semantic). */
  startAt: string;
  endAt: string | null;
  hours: string | null;
  hoursKnown: boolean;
  fee: string | null;
  homepageUrl: string | null;
  ticketUrl: string | null;
  imageUrl: string | null;
  imageLicense: string | null;
  source: EventSource;
  sourceId: string;
  updatedAt: string;
  status: EventStatus;
  relatedRoomId: string | null;
}

export interface IeumEventView extends IeumEvent {
  calendarState: EventCalendarState;
  openNow: OpenNowState;
  /** Days until start when upcoming; 0 if starts today; null otherwise. */
  dDay: number | null;
}

export interface EventsSnapshotMeta {
  lastUpdatedAt: string | null;
  stale: boolean;
  configured: boolean;
  source: EventSource | "none";
  callCount: number;
  message?: string;
}

export interface EventsListResponse {
  events: IeumEventView[];
  meta: EventsSnapshotMeta;
}

export interface EventDetailResponse {
  event: IeumEventView | null;
  meta: EventsSnapshotMeta;
}

export type EventFilterChip =
  | "all"
  | "festival"
  | "today"
  | "week"
  | "ongoing";
