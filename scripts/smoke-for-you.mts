/**
 * Phase 6.3 / 8.6 — FOR YOU ranking (match count, exclude ended/joined, never fake).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EMPTY_INTEREST_MATCH,
  matchInterests,
  rankClubsForYou,
  rankEventsForYou,
  rankRoomsForYou,
} from "../src/lib/matching/index.ts";
import type { ClubPublicCard } from "../src/lib/clubs/types.ts";
import type { IeumEventView } from "../src/lib/events/types.ts";
import type { Room } from "../src/lib/rooms/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function sampleEvent(
  partial: Partial<IeumEventView> & Pick<IeumEventView, "id" | "title" | "interestTags" | "calendarState" | "startAt">,
): IeumEventView {
  return {
    source: "seoul",
    sourceId: partial.id,
    type: "concert",
    openNow: "unknown",
    dDay: partial.calendarState === "upcoming" ? 3 : null,
    endAt: partial.endAt ?? partial.startAt,
    venue: "한강",
    address: null,
    roadAddress: null,
    jibunAddress: null,
    district: "영등포구",
    lat: 37.5,
    lng: 126.9,
    coordsValidated: true,
    hours: null,
    hoursKnown: false,
    fee: null,
    intro: null,
    imageUrl: null,
    imageLicense: null,
    homepageUrl: null,
    ticketUrl: null,
    updatedAt: "2026-12-09T00:00:00+09:00",
    status: "scheduled",
    relatedRoomId: null,
    ...partial,
  };
}

const member = ["music", "cafe", "walk"];

const events: IeumEventView[] = [
  sampleEvent({
    id: "e-ended",
    title: "지난 콘서트",
    interestTags: ["music"],
    calendarState: "ended",
    startAt: "2026-11-01",
    endAt: "2026-11-02",
  }),
  sampleEvent({
    id: "e-one",
    title: "카페 전시",
    interestTags: ["cafe"],
    calendarState: "upcoming",
    startAt: "2026-12-20",
    type: "exhibition",
  }),
  sampleEvent({
    id: "e-two",
    title: "한강 콘서트",
    interestTags: ["music", "walk", "nature"],
    calendarState: "ongoing",
    startAt: "2026-12-01",
    endAt: "2026-12-31",
  }),
  sampleEvent({
    id: "e-none",
    title: "등산 모임",
    interestTags: ["hiking"],
    calendarState: "ongoing",
    startAt: "2026-12-01",
  }),
  sampleEvent({
    id: "e-cancel",
    title: "취소된 음악",
    interestTags: ["music"],
    calendarState: "upcoming",
    startAt: "2026-12-25",
    status: "cancelled",
  }),
];

// Guest / empty → never fake
assert.deepEqual(rankEventsForYou(null, events), []);
assert.deepEqual(rankEventsForYou([], events), []);
assert.equal(matchInterests(null, ["music"]).matched, false);
assert.deepEqual(matchInterests(["music"], []), EMPTY_INTEREST_MATCH);

const ranked = rankEventsForYou(member, events);
assert.equal(ranked.length, 2);
assert.equal(ranked[0]!.event.id, "e-two"); // count 2 (music+walk) + ongoing
assert.equal(ranked[0]!.match.count, 2);
assert.deepEqual(ranked[0]!.match.matchedTags.sort(), ["music", "walk"].sort());
assert.equal(ranked[1]!.event.id, "e-one");
assert.equal(ranked[1]!.match.count, 1);
// Ended / mismatch / cancelled excluded
assert.ok(!ranked.some((r) => r.event.id === "e-ended"));
assert.ok(!ranked.some((r) => r.event.id === "e-none"));
assert.ok(!ranked.some((r) => r.event.id === "e-cancel"));

const rooms: Room[] = [
  {
    id: "r1",
    name: "산책 카페",
    topic: "수다",
    category: "일상 / 취미",
    intro: "",
    lat: 37.5,
    lng: 127,
    createdAt: "2026-12-01T00:00:00+09:00",
    createdByNickname: "호스트",
    occupantCount: 0,
    interestSlugs: ["cafe", "walk"],
  },
  {
    id: "r2",
    name: "음악방",
    topic: "플리",
    category: "음악 / 영화",
    intro: "",
    lat: 37.51,
    lng: 127.01,
    createdAt: "2026-12-01T00:00:00+09:00",
    createdByNickname: "호스트",
    occupantCount: 0,
    interestSlugs: ["music"],
  },
  {
    id: "r3",
    name: "등산방",
    topic: "",
    category: "스포츠",
    intro: "",
    lat: 37.52,
    lng: 127.02,
    createdAt: "2026-12-01T00:00:00+09:00",
    createdByNickname: "호스트",
    occupantCount: 0,
    interestSlugs: ["hiking"],
  },
  {
    id: "r4",
    name: "무태그",
    topic: "",
    category: "자유 주제",
    intro: "",
    lat: 37.53,
    lng: 127.03,
    createdAt: "2026-12-01T00:00:00+09:00",
    createdByNickname: "호스트",
    occupantCount: 0,
    interestSlugs: [],
  },
];

assert.deepEqual(rankRoomsForYou(null, rooms, { r1: 3 }), []);

const roomRanked = rankRoomsForYou(member, rooms, { r2: 5, r1: 1 });
assert.equal(roomRanked.length, 2);
// r1 count=2 beats r2 count=1 even though r2 has more active
assert.equal(roomRanked[0]!.room.id, "r1");
assert.equal(roomRanked[0]!.match.count, 2);
assert.equal(roomRanked[1]!.room.id, "r2");
assert.equal(roomRanked[1]!.activeCount, 5);
assert.ok(!roomRanked.some((r) => r.room.id === "r3"));
assert.ok(!roomRanked.some((r) => r.room.id === "r4"));

// Same match count → higher active first
const tieRooms: Room[] = [
  { ...rooms[1]!, id: "a", name: "A방", interestSlugs: ["music"] },
  { ...rooms[1]!, id: "b", name: "B방", interestSlugs: ["music"] },
];
const tie = rankRoomsForYou(["music"], tieRooms, { b: 4, a: 1 });
assert.equal(tie[0]!.room.id, "b");
assert.equal(tie[1]!.room.id, "a");

// Route + chrome + CSS contract (Phase 7.7: FOR YOU lives in shared IeumAppNav)
const page = readFileSync(join(root, "src/app/for-you/page.tsx"), "utf8");
assert.ok(page.includes("ForYouPage"));
const chrome = readFileSync(join(root, "src/components/map/MapChrome.tsx"), "utf8");
assert.ok(chrome.includes("IeumAppNav"));
const nav = readFileSync(join(root, "src/components/nav/IeumAppNav.tsx"), "utf8");
assert.ok(nav.includes("FOR YOU"));
assert.ok(nav.includes("APP_PATHS.forYou") || nav.includes('"/for-you"'));
const seoul = readFileSync(join(root, "src/components/map/SeoulMap.tsx"), "utf8");
assert.ok(seoul.includes('searchParams.get("room")'));
assert.ok(seoul.includes('searchParams.get("event")'));
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
assert.ok(css.includes(".for-you"));
assert.ok(css.includes("--ieum-lavender"));
assert.ok(css.includes(".ieum-nav"));

// Privacy: FOR YOU room card must not mention peer profile interests
const roomCard = readFileSync(
  join(root, "src/components/for-you/ForYouRoomCard.tsx"),
  "utf8",
);
assert.ok(roomCard.includes("interestSlugs"));
assert.ok(!roomCard.includes("profile_interests"));
assert.ok(!roomCard.includes("fetchOwnInterestSlugs"));

// Phase 8.6 — club ranking: active + overlap only; exclude ended + joined
function sampleClub(
  partial: Partial<ClubPublicCard> &
    Pick<ClubPublicCard, "id" | "name" | "interest_tags" | "status">,
): ClubPublicCard {
  return {
    intro: "",
    region_sido: "seoul",
    region_sigungu: null,
    join_mode: "open",
    capacity: 30,
    member_count: 3,
    cover_interest_slug: partial.interest_tags[0] ?? null,
    created_at: "2026-12-10T00:00:00+09:00",
    ...partial,
  };
}

const clubs: ClubPublicCard[] = [
  sampleClub({
    id: "c-ended",
    name: "끝난 클럽",
    interest_tags: ["music"],
    status: "ended",
    member_count: 9,
  }),
  sampleClub({
    id: "c-joined",
    name: "이미 가입",
    interest_tags: ["music", "cafe"],
    status: "active",
    member_count: 8,
  }),
  sampleClub({
    id: "c-two",
    name: "산책 카페 클럽",
    interest_tags: ["cafe", "walk"],
    status: "active",
    member_count: 4,
  }),
  sampleClub({
    id: "c-one",
    name: "음악 클럽",
    interest_tags: ["music"],
    status: "active",
    member_count: 12,
  }),
  sampleClub({
    id: "c-none",
    name: "등산 클럽",
    interest_tags: ["hiking"],
    status: "active",
    member_count: 5,
  }),
];

assert.deepEqual(rankClubsForYou(null, clubs), []);
assert.deepEqual(rankClubsForYou([], clubs), []);

const clubRanked = rankClubsForYou(member, clubs, ["c-joined"]);
assert.equal(clubRanked.length, 2);
assert.equal(clubRanked[0]!.club.id, "c-two"); // match 2
assert.equal(clubRanked[0]!.match.count, 2);
assert.equal(clubRanked[1]!.club.id, "c-one"); // match 1, higher members than none
assert.ok(!clubRanked.some((r) => r.club.id === "c-ended"));
assert.ok(!clubRanked.some((r) => r.club.id === "c-joined"));
assert.ok(!clubRanked.some((r) => r.club.id === "c-none"));

const forYouPage = readFileSync(
  join(root, "src/components/for-you/ForYouPage.tsx"),
  "utf8",
);
assert.ok(forYouPage.includes("rankClubsForYou"));
assert.ok(forYouPage.includes("ForYouClubCard"));
const clubCard = readFileSync(
  join(root, "src/components/for-you/ForYouClubCard.tsx"),
  "utf8",
);
assert.ok(clubCard.includes("for-you-card__match-star"));
assert.ok(!clubCard.includes("profile_interests"));
assert.ok(css.includes(".for-you-card--club"));

console.log("smoke-for-you: ok");
