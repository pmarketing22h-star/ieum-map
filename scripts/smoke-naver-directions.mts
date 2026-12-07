/**
 * Phase 4.5 — Naver URL Scheme builders (no paid API, no live GPS).
 */
import assert from "node:assert/strict";
import {
  NAVER_MAP_APP_STORE,
  NAVER_MAP_PLAY_STORE,
  buildNaverAndroidIntentUrl,
  buildNaverDirectionsUrls,
  buildNaverMapSearchUrl,
  buildNaverRouteScheme,
  detectNaverClientKind,
  isValidNaverSchemeDestination,
  naverDirectionsButtonLabel,
} from "../src/lib/map/naver-directions.ts";

const seoulCityHall = {
  lat: 37.566535,
  lng: 126.9779692,
  name: "서울시청",
};

assert.equal(isValidNaverSchemeDestination(37.566535, 126.9779692), true);
assert.equal(isValidNaverSchemeDestination(0, 0), false);
assert.equal(isValidNaverSchemeDestination(51, 0), false);

const publicUrl = buildNaverRouteScheme(seoulCityHall, "public", "https://ieum.example");
assert.ok(publicUrl);
assert.match(publicUrl!, /^nmap:\/\/route\/public\?/);
assert.match(publicUrl!, /dlat=37\.566535/);
assert.match(publicUrl!, /dlng=126\.9779692/);
assert.match(publicUrl!, /dname=%EC%84%9C%EC%9A%B8%EC%8B%9C%EC%B2%AD/);
assert.match(publicUrl!, /appname=https%3A%2F%2Fieum\.example/);
// Start omitted → Naver app uses device current location (no IEUM GPS).
assert.doesNotMatch(publicUrl!, /slat=/);
assert.doesNotMatch(publicUrl!, /slng=/);

for (const mode of ["car", "walk", "bicycle"] as const) {
  const url = buildNaverRouteScheme(seoulCityHall, mode, "https://ieum.example");
  assert.ok(url?.startsWith(`nmap://route/${mode}?`));
}

assert.equal(
  buildNaverRouteScheme({ lat: 0, lng: 0, name: "x" }, "public"),
  null,
);

const intent = buildNaverAndroidIntentUrl(
  seoulCityHall,
  "public",
  "https://ieum.example",
);
assert.ok(intent);
assert.match(intent!, /^intent:\/\/route\/public\?/);
assert.match(intent!, /#Intent;scheme=nmap;/);
assert.match(intent!, /package=com\.nhn\.android\.nmap;end$/);

const search = buildNaverMapSearchUrl(seoulCityHall);
assert.equal(
  search,
  "https://map.naver.com/p/search/%EC%84%9C%EC%9A%B8%EC%8B%9C%EC%B2%AD",
);

const bundle = buildNaverDirectionsUrls(
  seoulCityHall,
  "public",
  "https://ieum.example",
);
assert.ok(bundle);
assert.equal(bundle!.playStoreUrl, NAVER_MAP_PLAY_STORE);
assert.equal(bundle!.appStoreUrl, NAVER_MAP_APP_STORE);
assert.equal(bundle!.playStoreUrl, "market://details?id=com.nhn.android.nmap");
assert.equal(
  bundle!.appStoreUrl,
  "http://itunes.apple.com/app/id311867728?mt=8",
);

assert.equal(detectNaverClientKind("Mozilla/5.0 (Windows NT 10.0)"), "desktop");
assert.equal(
  detectNaverClientKind("Mozilla/5.0 (Linux; Android 14)"),
  "android",
);
assert.equal(
  detectNaverClientKind("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"),
  "ios",
);
assert.equal(naverDirectionsButtonLabel("desktop"), "네이버 지도에서 보기");
assert.equal(naverDirectionsButtonLabel("android"), "네이버 지도 길찾기");
assert.equal(naverDirectionsButtonLabel("ios"), "네이버 지도 길찾기");

console.log("smoke-naver-directions: ok");
