/**
 * Phase 4.1–4.3 — Live Event World common model (multi-source).
 * Extensible for future regional APIs. Only fields backed by a provider;
 * no fabricated metrics. Fake events forbidden.
 */

/** Known providers today; leave room for kopis / regional later. */
export type EventSource = "tourapi" | "seoul";

/**
 * Phase 4.6 classification used for filters + pixel object sprites.
 * Object = kind; glow/state (mint active room / gold ongoing / future interest·saved)
 * stays orthogonal.
 */
export type EventType =
  | "festival"
  | "concert"
  | "classic"
  | "performance"
  | "exhibition"
  | "culture"
  | "film"
  | "sports"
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
  /** Combined display address when provider does not split road/jibun. */
  address: string | null;
  /** TourAPI addr1 (road) — preferred for Naver place search. */
  roadAddress: string | null;
  /** TourAPI addr2 (jibun / detail) — never invent. */
  jibunAddress: string | null;
  /** Seoul GUNAME (구) — for PLACE+GUNAME when no street address. */
  district: string | null;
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
  /**
   * Phase 6.1 — derived interest_tags slugs (same 24 as profile).
   * Empty when uncertain; never forced. Multi-tag OK. Not a DB column.
   */
  interestTags: string[];
}

export interface IeumEventView extends IeumEvent {
  calendarState: EventCalendarState;
  openNow: OpenNowState;
  /** Days until start when upcoming; 0 if starts today; null otherwise. */
  dDay: number | null;
}

export interface EventsSourceFlags {
  tourapi: boolean;
  seoul: boolean;
}

export interface EventsCallCounts {
  tourapi: number;
  seoul: number;
}

export interface EventsSnapshotMeta {
  lastUpdatedAt: string | null;
  stale: boolean;
  /** True when at least one provider key is configured. */
  configured: boolean;
  /** Which providers contributed / are configured. */
  source: EventSource | "mixed" | "none";
  sources: EventsSourceFlags;
  /** Total upstream calls used to build the last snapshot. */
  callCount: number;
  callCounts: EventsCallCounts;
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

/** Type chips + existing date chips. */
export type EventFilterChip =
  | "all"
  | "festival"
  | "concert"
  | "theater"
  | "exhibition"
  | "other"
  | "today"
  | "week"
  | "ongoing";
