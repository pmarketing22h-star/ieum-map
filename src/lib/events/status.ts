import type {
  EventCalendarState,
  IeumEvent,
  IeumEventView,
  OpenNowState,
} from "./types";

const SEOUL_TZ = "Asia/Seoul";

/** Calendar YYYY-MM-DD in Asia/Seoul. */
export function seoulTodayYmd(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SEOUL_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** TourAPI YYYYMMDD → YYYY-MM-DD */
export function ymdCompactToIso(compact: string | null | undefined): string | null {
  const s = (compact ?? "").trim();
  if (!/^\d{8}$/.test(s)) return null;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function daysBetween(aYmd: string, bYmd: string): number {
  // Interpret as Seoul calendar midnights via UTC noon trick.
  const a = Date.parse(`${aYmd}T12:00:00+09:00`);
  const b = Date.parse(`${bYmd}T12:00:00+09:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function deriveCalendarState(
  startAt: string,
  endAt: string | null,
  today = seoulTodayYmd(),
): EventCalendarState {
  const end = endAt ?? startAt;
  if (end < today) return "ended";
  if (startAt > today) return "upcoming";
  if (end === today) return "ends_today";
  return "ongoing";
}

export function deriveDDay(
  startAt: string,
  calendarState: EventCalendarState,
  today = seoulTodayYmd(),
): number | null {
  if (calendarState !== "upcoming") return null;
  return Math.max(0, daysBetween(today, startAt));
}

/**
 * Hours are free-text from TourAPI; without a reliable parse → unknown.
 * Unknown hours must NEVER be treated as open-now.
 */
export function deriveOpenNow(hoursKnown: boolean): OpenNowState {
  if (!hoursKnown) return "unknown";
  return "unknown";
}

export function toEventView(event: IeumEvent, today = seoulTodayYmd()): IeumEventView {
  const calendarState = deriveCalendarState(event.startAt, event.endAt, today);
  return {
    ...event,
    calendarState,
    openNow: deriveOpenNow(event.hoursKnown),
    dDay: deriveDDay(event.startAt, calendarState, today),
  };
}

/** Map-visible: validated coords + not ended/cancelled. */
export function isMapVisible(view: IeumEventView): boolean {
  if (!view.coordsValidated || view.lat === null || view.lng === null) return false;
  if (view.status === "cancelled" || view.status === "pending") return false;
  if (view.calendarState === "ended") return false;
  return true;
}

export function formatSeoulTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: SEOUL_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}
