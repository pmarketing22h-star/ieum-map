/**
 * Phase 6.1 — interest matching + event auto-tags + room tag bounds.
 */
import assert from "node:assert/strict";
import { INTEREST_CATALOG } from "../src/lib/auth/interests.ts";
import {
  deriveEventInterestTags,
  EMPTY_INTEREST_MATCH,
  hasInterestMatch,
  matchInterests,
  MAX_ROOM_INTEREST_TAGS,
  normalizeRoomInterestSlugs,
  validateRoomInterestSelection,
} from "../src/lib/matching/index.ts";
import { parseCreateRoomBody } from "../src/lib/rooms/validate.ts";

assert.equal(INTEREST_CATALOG.length, 24);

// --- Intersection matcher ---
assert.deepEqual(matchInterests(null, ["music"]), EMPTY_INTEREST_MATCH);
assert.deepEqual(matchInterests(["music"], []), EMPTY_INTEREST_MATCH);
assert.deepEqual(matchInterests(["music", "cafe"], ["hiking"]), EMPTY_INTEREST_MATCH);

const hit = matchInterests(["music", "cafe", "walk"], ["cafe", "festival", "cafe"]);
assert.equal(hit.matched, true);
assert.equal(hit.count, 1);
assert.deepEqual(hit.matchedTags, ["cafe"]);
assert.equal(hasInterestMatch(["music"], ["music", "film"]), true);
assert.equal(hasInterestMatch(["music"], ["movie"]), false);

// Unknown slugs ignored (never invent)
assert.deepEqual(
  matchInterests(["not_a_real_tag", "music"], ["music", "bogus"]),
  matchInterests(["music"], ["music"]),
);

// --- Event auto-tags (minimize false positives) ---
assert.deepEqual(
  deriveEventInterestTags({
    type: "concert",
    title: "한강 여름 콘서트",
    intro: null,
    codename: "콘서트",
  }).sort(),
  ["music", "nature"].sort(),
);

assert.ok(
  deriveEventInterestTags({
    type: "exhibition",
    title: "현대미술 전시",
    intro: "갤러리 오픈",
    codename: "전시/미술",
  }).includes("exhibition"),
);

assert.ok(
  deriveEventInterestTags({
    type: "festival",
    title: "봄꽃 축제",
    intro: null,
  }).includes("festival"),
);

// culture / other: no forced primary from type alone
assert.deepEqual(
  deriveEventInterestTags({
    type: "other",
    title: "안내",
    intro: null,
  }),
  [],
);

// Ambiguous culture title without distinctive needles → empty or keyword-only
const cultureBare = deriveEventInterestTags({
  type: "culture",
  title: "문화",
  intro: null,
  codename: "기타",
});
assert.ok(!cultureBare.includes("social"));
assert.ok(!cultureBare.includes("festival"));

// Multi-tag OK
const multi = deriveEventInterestTags({
  type: "performance",
  title: "뮤지컬 공연과 사진 전시 콜라보",
  intro: "팝업스토어 연계",
  codename: "뮤지컬/오페라",
});
assert.ok(multi.includes("performance"));
assert.ok(multi.includes("music") || multi.includes("exhibition") || multi.includes("popup_store") || multi.includes("photo"));
assert.ok(multi.length >= 2);
assert.ok(multi.length <= 6);

// --- Room tags max 3 ---
assert.equal(MAX_ROOM_INTEREST_TAGS, 3);
assert.deepEqual(
  normalizeRoomInterestSlugs(["music", "cafe", "walk", "hiking"]),
  ["music", "cafe", "walk"],
);
assert.equal(
  validateRoomInterestSelection(["music", "cafe", "walk", "hiking"]).ok,
  false,
);
assert.equal(validateRoomInterestSelection(["music", "nope"]).ok, false);
assert.equal(validateRoomInterestSelection([]).ok, true);
assert.equal(validateRoomInterestSelection(["cafe", "dessert"]).ok, true);

const parsed = parseCreateRoomBody({
  name: "테스트방",
  topic: "짧은 주제",
  category: "일상 / 취미",
  intro: "소개 텍스트입니다",
  lat: 37.55,
  lng: 126.98,
  interestSlugs: ["cafe", "walk"],
});
assert.ok(!("error" in parsed));
if (!("error" in parsed)) {
  assert.deepEqual(parsed.interestSlugs, ["cafe", "walk"]);
}

const tooMany = parseCreateRoomBody({
  name: "테스트방",
  topic: "짧은 주제",
  category: "일상 / 취미",
  intro: "소개 텍스트입니다",
  lat: 37.55,
  lng: 126.98,
  interestSlugs: ["cafe", "walk", "music", "hiking"],
});
assert.ok("error" in tooMany);

// Guest / empty member → unmatched (generic map)
assert.equal(hasInterestMatch(null, ["music"]), false);
assert.equal(hasInterestMatch([], ["music"]), false);

console.log("smoke-interest-matching: ok");
