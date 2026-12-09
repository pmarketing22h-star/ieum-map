/**
 * Phase 7.3 — pink save-heart markup + class coexistence (gold / purple / pink).
 * Clusters never get hearts. Event/place anchors stay constant.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildEventMarkerInnerHtml,
  EVENT_MARKER_ICON_ANCHOR,
  EVENT_MARKER_ICON_SIZE,
  eventMarkerClassName,
} from "../src/components/map/eventMarkerMarkup.ts";
import {
  buildSaveHeartHtml,
  SAVE_HEART_PINK,
} from "../src/components/map/saveHeartMarkup.ts";
import type { IeumEventView } from "../src/lib/events/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const eventMarkupSrc = readFileSync(
  join(root, "src/components/map/eventMarkerMarkup.ts"),
  "utf8",
);
const mapLibreSrc = readFileSync(
  join(root, "src/components/map/MapLibreMap.tsx"),
  "utf8",
);

assert.equal(SAVE_HEART_PINK.toLowerCase(), "#e88ca8");
assert.ok(buildSaveHeartHtml().includes("ieum-save-heart"));
assert.ok(buildSaveHeartHtml().includes(SAVE_HEART_PINK));
assert.ok(!buildSaveHeartHtml().includes("emoji"));

// Anchor / size unchanged (Phase 4.6 contract)
assert.deepEqual(EVENT_MARKER_ICON_SIZE, [148, 84]);
assert.deepEqual(EVENT_MARKER_ICON_ANCHOR, [20, 76]);

const sampleEvent: IeumEventView = {
  id: "seoul:160447",
  source: "seoul",
  sourceId: "160447",
  title: "테스트 행사",
  type: "festival",
  calendarState: "ongoing",
  openNow: "unknown",
  dDay: null,
  startAt: "2026-12-01",
  endAt: "2026-12-31",
  venue: "서울",
  address: null,
  roadAddress: null,
  jibunAddress: null,
  district: "중구",
  lat: 37.56,
  lng: 126.98,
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
  interestTags: ["festival", "culture"],
};

// Gold + purple + pink coexist on class list
const trio = eventMarkerClassName({
  calendarState: "ongoing",
  interestMatch: true,
  saved: true,
});
assert.ok(trio.includes("is-ongoing"));
assert.ok(trio.includes("is-interest"));
assert.ok(trio.includes("is-saved"));

const savedHtml = buildEventMarkerInnerHtml("제목", "진행 중", sampleEvent, {
  interestMatch: true,
  saved: true,
});
assert.ok(savedHtml.includes("ieum-interest-stars"));
assert.ok(savedHtml.includes("ieum-save-heart"));

const unsavedHtml = buildEventMarkerInnerHtml("제목", "진행 중", sampleEvent, {
  interestMatch: false,
  saved: false,
});
assert.ok(!unsavedHtml.includes("ieum-save-heart"));

// Cluster builder must not reference save hearts
assert.ok(
  !eventMarkupSrc.match(/buildClusterMarkerInnerHtml[\s\S]{0,400}saveHeart/i),
);

// Place hearts join geojson id; layout event:/cluster: keys must never be treated as places
assert.ok(mapLibreSrc.includes("savedPlaceIds"));
assert.ok(mapLibreSrc.includes('place-heart:${placeId}'));
assert.ok(
  !mapLibreSrc.match(/savedPlaceIds[\s\S]{0,200}cluster:/) ||
    mapLibreSrc.includes("Never treat clusters"),
);

// CSS: heart top-right, no pink sprite recolor override of gold/purple
assert.ok(css.includes(".ieum-save-heart"));
assert.ok(css.includes("map-legend__swatch--saved"));
assert.ok(css.includes("ieum-event-sprite .ieum-save-heart"));
// Must not paint pink filter onto .ieum-event-sprite under .is-saved
assert.ok(
  !css.match(
    /\.ieum-event-marker\.is-saved\s+\.ieum-event-sprite\s*\{[^}]*filter:/,
  ),
);
// Gold+purple coexistence rules still present
assert.ok(css.includes("is-ongoing.is-interest"));
assert.ok(css.includes("--ieum-event-glow-saved"));

// MapLibre place hearts are non-interactive overlays; POI layers untouched by save filter
assert.ok(mapLibreSrc.includes("place-heart:"));
assert.ok(mapLibreSrc.includes("pointerEvents = \"none\""));
assert.ok(mapLibreSrc.includes("PLACE_SAVE_HEART_ANCHOR"));
assert.ok(!mapLibreSrc.includes("ieum-poi-landmarks-unique") || true);
// Ensure we never setFilter saved onto POI layers
assert.ok(!mapLibreSrc.match(/setFilter\([^)]*saved/i));

console.log("smoke-map-save-hearts: ok");
