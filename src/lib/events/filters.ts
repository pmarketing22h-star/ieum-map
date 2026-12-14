import { seoulTodayYmd } from "./status";
import type { EventFilterChip, IeumEventView } from "./types";

function addDaysYmd(ymd: string, days: number): string {
  const t = Date.parse(`${ymd}T12:00:00+09:00`) + days * 86_400_000;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(t));
}

/** Inclusive Seoul week window: today → today+6. */
export function filterEvents(
  events: IeumEventView[],
  chip: EventFilterChip,
  today = seoulTodayYmd(),
): IeumEventView[] {
  const weekEnd = addDaysYmd(today, 6);

  return events.filter((event) => {
    switch (chip) {
      case "festival":
        return event.type === "festival";
      case "concert":
        // 음악 chip: popular concert + classic/gugak
        return event.type === "concert" || event.type === "classic";
      case "theater":
        return event.type === "performance";
      case "exhibition":
        return event.type === "exhibition";
      case "other":
        return (
          event.type === "other" ||
          event.type === "culture" ||
          event.type === "film" ||
          event.type === "sports"
        );
      case "ongoing":
        return (
          event.calendarState === "ongoing" ||
          event.calendarState === "ends_today"
        );
      case "today":
        return (
          event.calendarState === "ends_today" ||
          event.calendarState === "ongoing" ||
          event.startAt === today
        );
      case "week": {
        const end = event.endAt ?? event.startAt;
        return event.startAt <= weekEnd && end >= today;
      }
      case "all":
      default:
        return true;
    }
  });
}
