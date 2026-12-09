/**
 * Phase 4.6.1 R1 — external link CTAs must be native target=_blank only;
 * helpers must never assign window.location (same-tab navigate / double-fire).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isExternalHttpUrl,
  openExternalHttpUrl,
} from "../src/lib/map/open-external-url.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

assert.equal(isExternalHttpUrl("https://map.naver.com/p/search/x"), true);
assert.equal(isExternalHttpUrl("http://example.com"), true);
assert.equal(isExternalHttpUrl("nmap://route/public?dlat=1"), false);
assert.equal(isExternalHttpUrl("intent://route#Intent;end"), false);
assert.equal(isExternalHttpUrl("javascript:alert(1)"), false);
assert.equal(isExternalHttpUrl(""), false);

// Without window (node): openExternalHttpUrl must no-op safely.
assert.equal(openExternalHttpUrl("https://example.com"), false);

const sources = [
  "src/lib/map/open-external-url.ts",
  "src/lib/map/naver-directions.ts",
  "src/components/map/EventPreview.tsx",
  "src/components/map/NaverDirectionsButton.tsx",
];

for (const rel of sources) {
  const text = readFileSync(join(root, rel), "utf8");
  // External-link path must not fall back to same-tab navigation.
  assert.doesNotMatch(
    text,
    /window\.location\.(assign|href)\s*=/,
    `${rel} must not assign window.location for external links`,
  );
  assert.doesNotMatch(
    text,
    /location\.assign\(/,
    `${rel} must not call location.assign for external links`,
  );
  assert.doesNotMatch(
    text,
    /top\.location/,
    `${rel} must not touch top.location for external links`,
  );
}

const openExternal = readFileSync(
  join(root, "src/lib/map/open-external-url.ts"),
  "utf8",
);
assert.match(openExternal, /window\.open\(/);
assert.match(openExternal, /noopener,noreferrer/);
// Must not treat null return as blocked → same-tab.
assert.doesNotMatch(openExternal, /if\s*\(\s*!?\s*win\b/);

const eventPreview = readFileSync(
  join(root, "src/components/map/EventPreview.tsx"),
  "utf8",
);
// Native single <a target=_blank> — no JS re-open on the CTA.
assert.match(eventPreview, /target="_blank"/);
assert.match(eventPreview, /rel="noopener noreferrer"/);
assert.match(eventPreview, /stopPropagation/);
assert.doesNotMatch(eventPreview, /openExternalHttpUrl/);
assert.doesNotMatch(eventPreview, /\.preventDefault\s*\(/);
assert.doesNotMatch(eventPreview, /window\.open\(/);

const naverBtn = readFileSync(
  join(root, "src/components/map/NaverDirectionsButton.tsx"),
  "utf8",
);
assert.match(naverBtn, /target="_blank"/);
assert.match(naverBtn, /rel="noopener noreferrer"/);
assert.match(naverBtn, /kind === "desktop"/);
assert.match(naverBtn, /pcSearchUrl/);
// Desktop must not preventDefault (native anchor); mobile may.
assert.match(naverBtn, /openNaverDirections/);

const naverOpen = readFileSync(
  join(root, "src/lib/map/naver-directions.ts"),
  "utf8",
);
assert.match(naverOpen, /openExternalHttpUrl/);
assert.match(naverOpen, /openAppSchemeWithHttpFallback/);
assert.doesNotMatch(naverOpen, /openIosNmapWithStoreFallback/);

console.log("smoke-external-link-open: ok");
