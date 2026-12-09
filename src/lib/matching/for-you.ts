/**
 * Phase 6.3 / 8.6 — FOR YOU ranking over Phase 6.1 matchInterests.
 * Never invents matches; never reads other members' profile interests.
 */

import type { ClubPublicCard } from "@/lib/clubs/types";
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

export interface ForYouClubItem {
  club: ClubPublicCard;
  match: InterestMatch;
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

/**
 * Rank matched clubs for FOR YOU (Phase 8.6).
 * - Active clubs only (ended excluded)
 * - Real interest intersection required (never fake)
 * - Exclude clubs the member already joined (new recs only)
 * - Primary: match count desc; secondary: member_count desc, then name
 */
export function rankClubsForYou(
  memberSlugs: readonly string[] | null | undefined,
  clubs: readonly ClubPublicCard[],
  excludeClubIds: ReadonlySet<string> | readonly string[] | null | undefined = null,
): ForYouClubItem[] {
  if (!memberSlugs || memberSlugs.length === 0) return [];

  const excluded = new Set<string>();
  if (excludeClubIds) {
    for (const id of excludeClubIds) {
      const trimmed = String(id ?? "").trim();
      if (trimmed) excluded.add(trimmed);
    }
  }

  const out: ForYouClubItem[] = [];
  for (const club of clubs) {
    if (club.status !== "active") continue;
    if (excluded.has(club.id)) continue;
    const match = matchInterests(memberSlugs, club.interest_tags);
    if (!match.matched || match.count <= 0) continue;
    out.push({ club, match });
  }

  out.sort((a, b) => {
    if (b.match.count !== a.match.count) return b.match.count - a.match.count;
    if (b.club.member_count !== a.club.member_count) {
      return b.club.member_count - a.club.member_count;
    }
    return a.club.name.localeCompare(b.club.name, "ko");
  });

  return out;
}

/** Guests / empty interests → empty lists (never fake). */
export function emptyForYouLists(): {
  events: ForYouEventItem[];
  rooms: ForYouRoomItem[];
  clubs: ForYouClubItem[];
} {
  return { events: [], rooms: [], clubs: [] };
}

export { EMPTY_INTEREST_MATCH };
