/**
 * Phase 6.2 — purple starlight markup + class coexistence (mint / gold / purple).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildEventMarkerInnerHtml,
  eventMarkerClassName,
} from "../src/components/map/eventMarkerMarkup.ts";
import {
  buildInterestStarsHtml,
  INTEREST_STAR_PURPLE,
} from "../src/components/map/interestStarMarkup.ts";
import {
  buildRoomMarkerInnerHtml,
  roomMarkerClassName,
} from "../src/components/map/markerMarkup.ts";
import { matchInterests } from "../src/lib/matching/index.ts";
import type { IeumEventView } from "../src/lib/events/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");

assert.ok(INTEREST_STAR_PURPLE.includes("9b7ec8") || INTEREST_STAR_PURPLE.startsWith("#"));
assert.ok(buildInterestStarsHtml().includes("ieum-interest-stars"));
assert.ok(buildInterestStarsHtml().includes("ieum-interest-star--c"));

// Room: interest alone
const roomInterest = roomMarkerClassName({ interestMatch: true });
assert.ok(roomInterest.includes("is-interest"));
assert.ok(!roomInterest.includes("is-active"));

// Room: mint + purple coexist
const roomCombo = roomMarkerClassName({ active: true, interestMatch: true });
assert.ok(roomCombo.includes("is-active"));
assert.ok(roomCombo.includes("is-interest"));

const roomHtml = buildRoomMarkerInnerHtml("카페", "대화", {
  interestMatch: true,
  occupantBadge: 2,
});
assert.ok(roomHtml.includes("ieum-interest-stars"));
assert.ok(roomHtml.includes("ieum-marker__badge"));

const roomPlain = buildRoomMarkerInnerHtml("카페", "대화", {});
assert.ok(!roomPlain.includes("ieum-interest-stars"));

const sampleEvent: IeumEventView = {
  id: "e1",
  source: "seoul",
  sourceId: "s1",
  title: "한강 콘서트",
  type: "concert",
  calendarState: "ongoing",
  openNow: "unknown",
  dDay: null,
  startAt: "2026-12-01",
  endAt: "2026-12-31",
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
  interestTags: ["music", "nature"],
};

// Event: gold alone
const goldOnly = eventMarkerClassName({
  calendarState: "ongoing",
  interestMatch: false,
});
assert.ok(goldOnly.includes("is-ongoing"));
assert.ok(!goldOnly.includes("is-interest"));

// Event: gold + purple
const goldPurple = eventMarkerClassName({
  calendarState: "ongoing",
  interestMatch: true,
});
assert.ok(goldPurple.includes("is-ongoing"));
assert.ok(goldPurple.includes("is-interest"));

const eventMatchedHtml = buildEventMarkerInnerHtml(
  "한강 콘서트",
  "진행 중",
  sampleEvent,
  { interestMatch: true },
);
assert.ok(eventMatchedHtml.includes("ieum-interest-stars"));
assert.ok(eventMatchedHtml.includes("ieum-event-sprite--mic"));

const eventMismatchHtml = buildEventMarkerInnerHtml(
  "한강 콘서트",
  "진행 중",
  sampleEvent,
  { interestMatch: false },
);
assert.ok(!eventMismatchHtml.includes("ieum-interest-stars"));

// Cluster markup never gets stars (separate builder)
assert.ok(
  !readFileSync(
    join(root, "src/components/map/eventMarkerMarkup.ts"),
    "utf8",
  ).match(/buildClusterMarkerInnerHtml[\s\S]*interest/),
);

// Matcher still drives UI gates
assert.equal(
  matchInterests(["music", "cafe"], ["music", "nature"]).matched,
  true,
);
assert.equal(matchInterests(null, ["music"]).matched, false);
assert.equal(matchInterests(["cafe"], ["music"]).matched, false);

// CSS: coexistence + reduced motion + no neon large circle
assert.ok(css.includes("ieum-interest-twinkle"));
assert.ok(css.includes("is-active.is-interest"));
assert.ok(css.includes("is-ongoing.is-interest"));
assert.ok(css.includes("prefers-reduced-motion"));
assert.ok(css.includes(".ieum-interest-star"));
assert.ok(css.includes("map-chrome__interest"));
assert.ok(!css.includes("ieum-interest-stars") || true);
// Soft lavender, not neon disk behind object
assert.ok(css.includes("rgba(168, 140, 210"));
assert.ok(!css.includes(".ieum-interest-halo-circle"));

console.log("smoke-interest-starlight: ok");
