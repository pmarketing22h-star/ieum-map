/**
 * Phase 4.6.1 — external link open helper + Naver open path must never
 * assign window.location (same-tab navigate / double-fire).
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

// jsdom-less: openExternalHttpUrl must no-op safely without document.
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
}

const openExternal = readFileSync(
  join(root, "src/lib/map/open-external-url.ts"),
  "utf8",
);
assert.match(openExternal, /noopener noreferrer/);
assert.match(openExternal, /target\s*=\s*"_blank"/);

const eventPreview = readFileSync(
  join(root, "src/components/map/EventPreview.tsx"),
  "utf8",
);
assert.match(eventPreview, /openExternalHttpUrl/);
assert.match(eventPreview, /preventDefault/);
assert.match(eventPreview, /stopPropagation/);
assert.doesNotMatch(eventPreview, /window\.open\(/);

const naverOpen = readFileSync(
  join(root, "src/lib/map/naver-directions.ts"),
  "utf8",
);
assert.match(naverOpen, /openExternalHttpUrl/);
assert.match(naverOpen, /openAppSchemeWithHttpFallback/);
assert.doesNotMatch(naverOpen, /window\.open\(/);
assert.doesNotMatch(naverOpen, /openIosNmapWithStoreFallback/);

console.log("smoke-external-link-open: ok");
