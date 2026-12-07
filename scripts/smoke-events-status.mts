/**
 * Phase 4.1–4.3 — pure unit smoke (no live API keys required).
 */
import assert from "node:assert/strict";
import {
  validateKoreaCoords,
  validateSeoulLotLat,
} from "../src/lib/events/coords.ts";
import {
  classifySeoulCodename,
  maskSeoulUrl,
  parseSeoulDate,
} from "../src/lib/events/seoul.ts";
import { eventDedupeKey, mergeEventSources } from "../src/lib/events/merge.ts";
import {
  deriveCalendarState,
  deriveDDay,
  deriveOpenNow,
  isMapVisible,
  toEventView,
  ymdCompactToIso,
} from "../src/lib/events/status.ts";
import type { IeumEvent } from "../src/lib/events/types.ts";
import { layoutEventsForZoom } from "../src/lib/events/collision.ts";
import { filterEvents } from "../src/lib/events/filters.ts";
import {
  sameExternalUrl,
  sanitizeExternalHttpUrl,
} from "../src/lib/events/urls.ts";

assert.equal(ymdCompactToIso("20260507"), "2026-05-07");
assert.equal(ymdCompactToIso("bad"), null);

assert.deepEqual(validateKoreaCoords("37.5", "127.0"), {
  lat: 37.5,
  lng: 127.0,
});
assert.equal(validateKoreaCoords("0", "0"), null);
assert.equal(validateKoreaCoords("51", "0"), null);

// Live Seoul orientation: LOT=lng, LAT=lat
assert.deepEqual(
  validateSeoulLotLat("126.978", "37.5665"),
  { lat: 37.5665, lng: 126.978 },
);
// Swapped fallback still accepted if values fit Korea
assert.deepEqual(
  validateSeoulLotLat("37.5665", "126.978"),
  { lat: 37.5665, lng: 126.978 },
);
assert.equal(validateSeoulLotLat("", ""), null);

assert.equal(parseSeoulDate("2026-12-01 00:00:00.0"), "2026-12-01");
assert.equal(classifySeoulCodename("콘서트"), "concert");
assert.equal(classifySeoulCodename("뮤지컬/오페라"), "performance");
assert.equal(classifySeoulCodename("전시/미술"), "exhibition");
assert.equal(classifySeoulCodename("축제-문화/예술"), "festival");
assert.equal(classifySeoulCodename("교육/체험"), "culture");
assert.equal(
  maskSeoulUrl("http://openapi.seoul.go.kr:8088/SECRETKEY/json/culturalEventInfo/1/5"),
  "http://openapi.seoul.go.kr:8088/***/json/culturalEventInfo/1/5",
);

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
  venue: "서울광장",
  address: null,
  roadAddress: null,
  jibunAddress: null,
  district: null,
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

const seoulDup: IeumEvent = {
  ...base,
  id: "seoul:dup",
  source: "seoul",
  sourceId: "dup",
  type: "concert",
};

const { events: merged, droppedDuplicates } = mergeEventSources(
  [base],
  [seoulDup],
);
assert.equal(merged.length, 1);
assert.equal(merged[0]!.source, "tourapi");
assert.equal(droppedDuplicates, 1);
assert.equal(eventDedupeKey(base), eventDedupeKey(seoulDup));

const view = toEventView(base, "2026-05-07");
assert.equal(view.calendarState, "ongoing");
assert.equal(isMapVisible(view), true);

const ended = toEventView({ ...base, endAt: "2026-05-01" }, "2026-05-07");
assert.equal(isMapVisible(ended), false);

const near = [
  toEventView(base, "2026-05-07"),
  toEventView(
    { ...base, id: "tourapi:2", lat: 37.5001, lng: 127.0001 },
    "2026-05-07",
  ),
];
const layout = layoutEventsForZoom(near, 10);
assert.equal(layout.length, 1);
assert.equal(layout[0]!.kind, "cluster");

const festOnly = filterEvents([view], "festival", "2026-05-07");
assert.equal(festOnly.length, 1);
const concertView = toEventView({ ...base, type: "concert" }, "2026-05-07");
assert.equal(filterEvents([concertView], "concert", "2026-05-07").length, 1);
assert.equal(filterEvents([concertView], "theater", "2026-05-07").length, 0);

// Phase 4.3.1 external link sanitizer
assert.equal(
  sanitizeExternalHttpUrl(
    "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode=1&menuNo=2",
  ),
  "https://culture.seoul.go.kr/culture/culture/cultureEvent/view.do?cultcode=1&menuNo=2",
);
assert.equal(
  sanitizeExternalHttpUrl(
    '<a href="https://www.visitkorea.or.kr/detail.html">link</a>',
  ),
  "https://www.visitkorea.or.kr/detail.html",
);
assert.equal(sanitizeExternalHttpUrl("javascript:alert(1)"), null);
assert.equal(sanitizeExternalHttpUrl("not a url"), null);
assert.equal(
  sameExternalUrl(
    "https://example.com/a",
    "https://example.com/a",
  ),
  true,
);
assert.equal(
  sameExternalUrl(
    "https://culture.seoul.go.kr/x",
    "https://www.instagram.com/y",
  ),
  false,
);

console.log("smoke-events-status: ok");
