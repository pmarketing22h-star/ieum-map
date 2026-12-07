/**
 * Phase 4.5 / 4.5.1 — Naver URL Scheme + place-accurate destinations.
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
  pickNaverPlaceQuery,
  resolveNaverDestination,
} from "../src/lib/map/naver-directions.ts";

const seoulCityHall = {
  lat: 37.566535,
  lng: 126.9779692,
  name: "서울시청",
  searchQuery: "서울시청",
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

// --- Phase 4.5.1 place accuracy ---

// ≥3 TourAPI-shaped: road addr preferred over title
const tourSamples = [
  {
    title: "보령머드축제",
    venue: "대천해수욕장",
    roadAddress: "충청남도 보령시 신흑동",
    jibunAddress: null as string | null,
    lat: 36.3194,
    lng: 126.5094,
    expectQuery: "충청남도 보령시 신흑동",
    expectSource: "road" as const,
  },
  {
    title: "진주남강유등축제",
    venue: "남강둔치",
    roadAddress: "경상남도 진주시 남강로",
    jibunAddress: "본성동 1",
    lat: 35.1802,
    lng: 128.1076,
    expectQuery: "경상남도 진주시 남강로",
    expectSource: "road" as const,
  },
  {
    title: "화천산천어축제",
    venue: "화천천",
    roadAddress: null as string | null,
    jibunAddress: "강원특별자치도 화천군 화천읍",
    lat: 38.1063,
    lng: 127.7082,
    expectQuery: "강원특별자치도 화천군 화천읍",
    expectSource: "jibun" as const,
  },
];

for (const sample of tourSamples) {
  const dest = resolveNaverDestination({
    lat: sample.lat,
    lng: sample.lng,
    title: sample.title,
    venue: sample.venue,
    roadAddress: sample.roadAddress,
    jibunAddress: sample.jibunAddress,
  });
  assert.ok(dest, `TourAPI resolve failed: ${sample.title}`);
  assert.equal(dest!.searchQuery, sample.expectQuery);
  assert.equal(dest!.querySource, sample.expectSource);
  assert.equal(dest!.name, sample.venue); // dname = venue, not title
  assert.notEqual(dest!.searchQuery, sample.title);
  const urls = buildNaverDirectionsUrls(dest!, "public", "https://ieum.example");
  assert.ok(urls);
  assert.ok(urls!.pcSearchUrl.includes(encodeURIComponent(sample.expectQuery)));
  assert.ok(urls!.nmapUrl.includes(`dname=${encodeURIComponent(sample.venue)}`));
}

// ≥3 Seoul-shaped: PLACE+GUNAME, never title, never invented bare "서울"
const seoulSamples = [
  {
    title: "서울시향 정기공연",
    venue: "세종문화회관",
    district: "종로구",
    lat: 37.5725,
    lng: 126.976,
    expectQuery: "종로구 세종문화회관",
  },
  {
    title: "한강달빛공연",
    venue: "여의도한강공원",
    district: "영등포구",
    lat: 37.5285,
    lng: 126.934,
    expectQuery: "영등포구 여의도한강공원",
  },
  {
    title: "북촌한옥마을 체험",
    venue: "북촌문화센터",
    district: "종로구",
    lat: 37.5826,
    lng: 126.985,
    expectQuery: "종로구 북촌문화센터",
  },
];

for (const sample of seoulSamples) {
  const dest = resolveNaverDestination({
    lat: sample.lat,
    lng: sample.lng,
    title: sample.title,
    venue: sample.venue,
    district: sample.district,
    address: null,
    roadAddress: null,
  });
  assert.ok(dest, `Seoul resolve failed: ${sample.title}`);
  assert.equal(dest!.searchQuery, sample.expectQuery);
  assert.equal(dest!.querySource, "district_venue");
  assert.equal(dest!.name, sample.venue);
  assert.notEqual(dest!.searchQuery, sample.title);
  assert.notEqual(dest!.searchQuery, "서울");
}

// ≥3 landmarks: placeName (not event title)
const landmarks = [
  { placeName: "경복궁", lat: 37.5796, lng: 126.977 },
  { placeName: "N서울타워", lat: 37.5512, lng: 126.9882 },
  { placeName: "해운대해수욕장", lat: 35.1585, lng: 129.1615 },
];
for (const lm of landmarks) {
  const dest = resolveNaverDestination({
    lat: lm.lat,
    lng: lm.lng,
    placeName: lm.placeName,
    title: "should-not-appear",
  });
  assert.ok(dest);
  assert.equal(dest!.searchQuery, lm.placeName);
  assert.equal(dest!.querySource, "landmark");
  assert.equal(dest!.name, lm.placeName);
}

// Title-alone / coords-only → hidden
assert.equal(
  resolveNaverDestination({
    lat: 37.5665,
    lng: 126.978,
    title: "아무 축제 이름만",
  }),
  null,
);
assert.equal(
  pickNaverPlaceQuery({
    lat: 37.5665,
    lng: 126.978,
    title: "아무 축제 이름만",
  }),
  null,
);

// Invented bare city address rejected
assert.equal(
  resolveNaverDestination({
    lat: 37.5665,
    lng: 126.978,
    title: "서울 페스티벌",
    address: "서울",
  }),
  null,
);

// Same venue, multi events → same place query
const sharedVenue = {
  venue: "올림픽공원",
  district: "송파구",
  lat: 37.521,
  lng: 127.122,
};
const a = resolveNaverDestination({
  ...sharedVenue,
  title: "공연 A",
});
const b = resolveNaverDestination({
  ...sharedVenue,
  title: "전시 B",
});
assert.ok(a && b);
assert.equal(a!.searchQuery, b!.searchQuery);
assert.equal(a!.searchQuery, "송파구 올림픽공원");
assert.equal(a!.name, "올림픽공원");
assert.equal(b!.name, "올림픽공원");

// PC search never uses title when venue/road present
const wrongBefore = "보령머드축제";
const after = resolveNaverDestination({
  lat: 36.3194,
  lng: 126.5094,
  title: wrongBefore,
  venue: "대천해수욕장",
  roadAddress: "충청남도 보령시 신흑동",
});
assert.ok(after);
assert.notEqual(after!.searchQuery, wrongBefore);
assert.equal(after!.searchQuery, "충청남도 보령시 신흑동");

console.log("smoke-naver-directions: ok");
