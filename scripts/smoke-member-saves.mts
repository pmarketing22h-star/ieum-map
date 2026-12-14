/**
 * Phase 7.2 — member saves helpers (canonical keys + image allowlist).
 * No live Supabase / no SQL execute.
 */
import assert from "node:assert/strict";
import {
  allowlistedImageSrc,
  isAllowedSaveImageHost,
  sanitizeSaveImageUrl,
} from "../src/lib/auth/save-image.ts";
import {
  isMapLayoutKey,
  parseCanonicalKey,
  placeCanonicalKey,
  snapshotFromEvent,
  snapshotFromLandmark,
} from "../src/lib/auth/saves.ts";

// --- Layout ids rejected ---
assert.equal(isMapLayoutKey("event:tourapi:123"), true);
assert.equal(isMapLayoutKey("cluster:12:1:tourapi:1"), true);
assert.equal(isMapLayoutKey("tourapi:123"), false);
assert.equal(parseCanonicalKey("event:tourapi:123"), null);
assert.equal(parseCanonicalKey("cluster:9:1:x"), null);

// --- Event keys ---
assert.deepEqual(parseCanonicalKey("tourapi:2912345"), {
  item_kind: "event",
  source: "tourapi",
  external_id: "2912345",
  canonical_key: "tourapi:2912345",
});
assert.deepEqual(parseCanonicalKey("seoul:abc123"), {
  item_kind: "event",
  source: "seoul",
  external_id: "abc123",
  canonical_key: "seoul:abc123",
});

// --- Place keys (158 GeoJSON pattern) ---
assert.equal(placeCanonicalKey("lm-namsan-tower"), "place:lm-namsan-tower");
assert.equal(
  placeCanonicalKey("place:station-seoul"),
  "place:station-seoul",
);
assert.equal(placeCanonicalKey("nominatim:123"), null);
assert.equal(placeCanonicalKey("kakao:abc"), null);
assert.equal(placeCanonicalKey("event:lm-x"), null);
assert.equal(placeCanonicalKey("random-search-hit"), null);

assert.deepEqual(parseCanonicalKey("place:metro-hongdae"), {
  item_kind: "place",
  source: "ieum_poi",
  external_id: "metro-hongdae",
  canonical_key: "place:metro-hongdae",
});

// --- Snapshots ---
const eventSnap = snapshotFromEvent({
  id: "tourapi:99",
  title: "한강 축제",
  source: "tourapi",
  sourceId: "99",
  type: "festival",
  lat: 37.5,
  lng: 127.0,
  coordsValidated: true,
  startAt: "2026-05-01",
  endAt: "2026-05-03",
  imageUrl: "https://tong.visitkorea.or.kr/cms/resource/99.jpg",
  venue: "여의도",
  address: null,
  roadAddress: null,
  district: null,
});
assert.ok(eventSnap);
assert.equal(eventSnap!.canonical_key, "tourapi:99");
assert.equal(eventSnap!.item_kind, "event");
assert.equal(eventSnap!.source, "tourapi");
assert.equal(
  eventSnap!.image_url,
  "https://tong.visitkorea.or.kr/cms/resource/99.jpg",
);
// No system columns on snapshot payload shape
assert.equal("id" in eventSnap!, false);
assert.equal("user_id" in eventSnap!, false);
assert.equal("created_at" in eventSnap!, false);

const badLayout = snapshotFromEvent({
  id: "event:tourapi:99",
  title: "bad",
  source: "tourapi",
  sourceId: "99",
  type: "festival",
  lat: 37.5,
  lng: 127.0,
  coordsValidated: true,
  startAt: "2026-05-01",
  endAt: null,
  imageUrl: null,
  venue: null,
  address: null,
  roadAddress: null,
  district: null,
});
// Falls back to source:sourceId
assert.ok(badLayout);
assert.equal(badLayout!.canonical_key, "tourapi:99");

const placeSnap = snapshotFromLandmark({
  id: "lm-gyeongbokgung",
  name: "경복궁",
  lat: 37.58,
  lng: 126.98,
  kind: "landmark",
});
assert.ok(placeSnap);
assert.equal(placeSnap!.canonical_key, "place:lm-gyeongbokgung");
assert.equal(placeSnap!.source, "ieum_poi");
assert.equal(placeSnap!.image_url, null);

assert.equal(
  snapshotFromLandmark({
    id: "nominatim:1",
    name: "search hit",
    lat: 37,
    lng: 127,
  }),
  null,
);

// --- Image allowlist ---
assert.equal(isAllowedSaveImageHost("tong.visitkorea.or.kr"), true);
assert.equal(isAllowedSaveImageHost("cdn.visitkorea.or.kr"), true);
assert.equal(isAllowedSaveImageHost("evil.visitkorea.or.kr.evil.com"), false);
assert.equal(isAllowedSaveImageHost("culture.seoul.go.kr"), true);
assert.equal(isAllowedSaveImageHost("example.com"), false);

assert.equal(
  sanitizeSaveImageUrl("http://tong.visitkorea.or.kr/x.jpg"),
  null,
);
assert.equal(
  sanitizeSaveImageUrl("javascript:alert(1)"),
  null,
);
assert.equal(
  sanitizeSaveImageUrl("https://evil.example/x.jpg"),
  null,
);
// Phase 7.5.1 M1 — reject credentialed URLs even on allowlisted hosts
assert.equal(
  sanitizeSaveImageUrl("https://user:pass@tong.visitkorea.or.kr/x.jpg"),
  null,
);
assert.equal(
  sanitizeSaveImageUrl("https://user@culture.seoul.go.kr/img/main.png"),
  null,
);
assert.ok(
  allowlistedImageSrc("https://culture.seoul.go.kr/img/main.png")?.startsWith(
    "https://culture.seoul.go.kr/",
  ),
);
// Unverified → null (UI uses pixel fallback)
assert.equal(allowlistedImageSrc("https://random-cdn.net/a.jpg"), null);

const unverifiedStored = snapshotFromEvent({
  id: "seoul:c1",
  title: "서울 전시",
  source: "seoul",
  sourceId: "c1",
  type: "exhibition",
  lat: null,
  lng: null,
  coordsValidated: false,
  startAt: "2026-01-01",
  endAt: "2026-01-02",
  imageUrl: "https://random-cdn.net/a.jpg",
  venue: "덕수궁",
  address: null,
  roadAddress: null,
  district: "중구",
});
assert.ok(unverifiedStored);
assert.equal(unverifiedStored!.image_url, null);

console.log("smoke-member-saves: ok");
