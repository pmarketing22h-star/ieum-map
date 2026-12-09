/**
 * Phase 6.3 — FOR YOU ranking over Phase 6.1 matchInterests.
 * Never invents matches; never reads other members' profile interests.
 */

import type { IeumEventView } from "@/lib/events/types";
import type { Room } from "@/lib/rooms/types";
import { matchInterests } from "./intersect";
import { EMPTY_INTEREST_MATCH, type InterestMatch } from "./types";

export interface ForYouEventItem {
  event: IeumEventView;
  match: InterestMatch;
}

export interface ForYouRoomItem {
  room: Room;
  match: InterestMatch;
  activeCount: number;
}

function eventStatusRank(state: IeumEventView["calendarState"]): number {
  // Ongoing / ends today first, then upcoming. Ended excluded upstream.
  if (state === "ongoing" || state === "ends_today") return 0;
  if (state === "upcoming") return 1;
  return 2;
}

/**
 * Rank matched cultural events for FOR YOU.
 * - Require real intersection (matchInterests)
 * - Exclude ended / cancelled / pending
 * - Primary: match count desc
 * - Secondary: ongoing before upcoming, then earlier startAt
 */
export function rankEventsForYou(
  memberSlugs: readonly string[] | null | undefined,
  events: readonly IeumEventView[],
): ForYouEventItem[] {
  if (!memberSlugs || memberSlugs.length === 0) return [];

  const out: ForYouEventItem[] = [];
  for (const event of events) {
    if (event.calendarState === "ended") continue;
    if (event.status === "cancelled" || event.status === "pending") continue;
    const match = matchInterests(memberSlugs, event.interestTags);
    if (!match.matched || match.count <= 0) continue;
    out.push({ event, match });
  }

  out.sort((a, b) => {
    if (b.match.count !== a.match.count) return b.match.count - a.match.count;
    const ra = eventStatusRank(a.event.calendarState);
    const rb = eventStatusRank(b.event.calendarState);
    if (ra !== rb) return ra - rb;
    const byStart = a.event.startAt.localeCompare(b.event.startAt);
    if (byStart !== 0) return byStart;
    return a.event.id.localeCompare(b.event.id);
  });

  return out;
}

/**
 * Rank matched chat rooms for FOR YOU.
 * Uses public rooms.interestSlugs only — never peer profile interests.
 * - Primary: match count desc
 * - Secondary: live active count desc, then name
 */
export function rankRoomsForYou(
  memberSlugs: readonly string[] | null | undefined,
  rooms: readonly Room[],
  activeCounts: Readonly<Record<string, number>> = {},
): ForYouRoomItem[] {
  if (!memberSlugs || memberSlugs.length === 0) return [];

  const out: ForYouRoomItem[] = [];
  for (const room of rooms) {
    const match = matchInterests(memberSlugs, room.interestSlugs);
    if (!match.matched || match.count <= 0) continue;
    const activeCount = activeCounts[room.id] ?? 0;
    out.push({ room, match, activeCount });
  }

  out.sort((a, b) => {
    if (b.match.count !== a.match.count) return b.match.count - a.match.count;
    if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount;
    return a.room.name.localeCompare(b.room.name, "ko");
  });

  return out;
}

/** Guests / empty interests → empty lists (never fake). */
export function emptyForYouLists(): {
  events: ForYouEventItem[];
  rooms: ForYouRoomItem[];
} {
  return { events: [], rooms: [] };
}

export { EMPTY_INTEREST_MATCH };
