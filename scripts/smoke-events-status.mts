/**
 * Phase 4.1 — pure unit smoke for Asia/Seoul calendar + coords (no TourAPI key).
 */
import assert from "node:assert/strict";
import { validateKoreaCoords } from "../src/lib/events/coords.ts";
import {
  deriveCalendarState,
  deriveDDay,
  deriveOpenNow,
  isMapVisible,
  toEventView,
  ymdCompactToIso,
} from "../src/lib/events/status.ts";
import type { IeumEvent } from "../src/lib/events/types.ts";
import { thinEventsForZoom } from "../src/lib/events/collision.ts";
import { filterEvents } from "../src/lib/events/filters.ts";

assert.equal(ymdCompactToIso("20260507"), "2026-05-07");
assert.equal(ymdCompactToIso("bad"), null);

assert.deepEqual(validateKoreaCoords("37.5", "127.0"), {
  lat: 37.5,
  lng: 127.0,
});
assert.equal(validateKoreaCoords("0", "0"), null);
assert.equal(validateKoreaCoords("51", "0"), null);

assert.equal(deriveCalendarState("2026-05-10", "2026-05-12", "2026-05-07"), "upcoming");
assert.equal(deriveCalendarState("2026-05-01", "2026-05-20", "2026-05-07"), "ongoing");
assert.equal(deriveCalendarState("2026-05-01", "2026-05-07", "2026-05-07"), "ends_today");
assert.equal(deriveCalendarState("2026-04-01", "2026-04-30", "2026-05-07"), "ended");
assert.equal(deriveDDay("2026-05-10", "upcoming", "2026-05-07"), 3);
assert.equal(deriveOpenNow(false), "unknown");
assert.equal(deriveOpenNow(true), "unknown");

const base: IeumEvent = {
  id: "tourapi:1",
  title: "테스트 축제",
  type: "festival",
  intro: null,
  venue: null,
  address: null,
  lat: 37.5,
  lng: 127.0,
  coordsValidated: true,
  startAt: "2026-05-01",
  endAt: "2026-05-20",
  hours: null,
  hoursKnown: false,
  fee: null,
  homepageUrl: null,
  ticketUrl: null,
  imageUrl: null,
  imageLicense: null,
  source: "tourapi",
  sourceId: "1",
  updatedAt: new Date().toISOString(),
  status: "ongoing",
  relatedRoomId: null,
};

const view = toEventView(base, "2026-05-07");
assert.equal(view.calendarState, "ongoing");
assert.equal(isMapVisible(view), true);

const ended = toEventView({ ...base, endAt: "2026-05-01" }, "2026-05-07");
assert.equal(isMapVisible(ended), false);

const near = [
  toEventView(base, "2026-05-07"),
  toEventView({ ...base, id: "tourapi:2", lat: 37.5001, lng: 127.0001 }, "2026-05-07"),
];
const thinned = thinEventsForZoom(near, 10);
assert.equal(thinned.length, 1);

const festOnly = filterEvents([view], "festival", "2026-05-07");
assert.equal(festOnly.length, 1);

console.log("smoke-events-status: ok");
