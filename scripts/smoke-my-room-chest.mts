/**
 * Phase 7.4 — MY ROOM treasure chest helpers (classify / deep-link / shared load).
 * No live Supabase / no SQL execute.
 */
import assert from "node:assert/strict";
import {
  buildChestFlyPayload,
  chestMapHref,
  prepareChestMapNavigation,
} from "../src/lib/auth/chest-fly.ts";
import {
  classifySaveOrigin,
  hasSaveSnapshotCoords,
  memberSaveInsertFromRow,
  memberSaveRowFromInsert,
  parseCanonicalKey,
  savedKeysFromRows,
  type MemberSaveRow,
} from "../src/lib/auth/saves.ts";

function row(partial: Partial<MemberSaveRow> & Pick<MemberSaveRow, "canonical_key" | "title" | "item_kind" | "source" | "external_id">): MemberSaveRow {
  const parsed = parseCanonicalKey(partial.canonical_key);
  assert.ok(parsed);
  return {
    id: partial.id ?? "id-1",
    item_kind: partial.item_kind,
    source: partial.source,
    external_id: partial.external_id,
    canonical_key: partial.canonical_key,
    title: partial.title,
    lat: partial.lat ?? null,
    lng: partial.lng ?? null,
    event_type: partial.event_type ?? null,
    place_kind: partial.place_kind ?? null,
    start_at: partial.start_at ?? null,
    end_at: partial.end_at ?? null,
    image_url: partial.image_url ?? null,
    venue_label: partial.venue_label ?? null,
    created_at: partial.created_at ?? "2026-12-09T00:00:00.000Z",
  };
}

// --- Shared keys from rows ---
const rows = [
  row({
    canonical_key: "tourapi:1",
    item_kind: "event",
    source: "tourapi",
    external_id: "1",
    title: "A",
    created_at: "2026-12-09T12:00:00.000Z",
  }),
  row({
    canonical_key: "place:lm-namsan-tower",
    item_kind: "place",
    source: "ieum_poi",
    external_id: "lm-namsan-tower",
    title: "N타워",
    lat: 37.55,
    lng: 126.98,
    created_at: "2026-12-08T12:00:00.000Z",
  }),
];
const keys = savedKeysFromRows(rows);
assert.equal(keys.size, 2);
assert.equal(keys.has("tourapi:1"), true);
assert.equal(keys.has("place:lm-namsan-tower"), true);

// --- Origin classify: live / ended / missing / both ---
const liveEvents = new Set(["tourapi:1"]);
const livePlaces = new Set(["lm-namsan-tower"]);
assert.equal(
  classifySaveOrigin(rows[0]!, {
    liveEventIds: liveEvents,
    livePlaceIds: livePlaces,
    todayYmd: "2026-12-09",
  }),
  "present",
);

const ended = row({
  canonical_key: "seoul:99",
  item_kind: "event",
  source: "seoul",
  external_id: "99",
  title: "지난 축제",
  start_at: "2026-01-01",
  end_at: "2026-01-03",
  lat: 37.5,
  lng: 127.0,
});
assert.equal(
  classifySaveOrigin(ended, {
    liveEventIds: new Set(["seoul:99"]),
    livePlaceIds: livePlaces,
    todayYmd: "2026-12-09",
  }),
  "ended",
);
assert.equal(
  classifySaveOrigin(ended, {
    liveEventIds: new Set(),
    livePlaceIds: livePlaces,
    todayYmd: "2026-12-09",
  }),
  "ended_missing",
);

const missingPlace = row({
  canonical_key: "place:lm-gone",
  item_kind: "place",
  source: "ieum_poi",
  external_id: "lm-gone",
  title: "사라진 장소",
  lat: 37.1,
  lng: 127.1,
});
assert.equal(
  classifySaveOrigin(missingPlace, {
    liveEventIds: liveEvents,
    livePlaceIds: livePlaces,
    todayYmd: "2026-12-09",
  }),
  "missing",
);

// --- Coords gate (no invented coords) ---
assert.equal(hasSaveSnapshotCoords({ lat: null, lng: null }), false);
assert.equal(hasSaveSnapshotCoords({ lat: 37.5, lng: 127 }), true);
assert.equal(hasSaveSnapshotCoords({ lat: 999, lng: 127 }), false);
assert.equal(chestMapHref(ended), "/map?event=seoul%3A99");
assert.equal(
  chestMapHref(rows[1]!),
  "/map?place=lm-namsan-tower",
);
assert.equal(
  chestMapHref(
    row({
      canonical_key: "tourapi:2",
      item_kind: "event",
      source: "tourapi",
      external_id: "2",
      title: "좌표없음",
    }),
  ),
  null,
);

// --- Handoff payload ---
const payload = buildChestFlyPayload(ended, "ended_missing");
assert.equal(payload.canonical_key, "seoul:99");
assert.equal(payload.origin, "ended_missing");
assert.equal(payload.lat, 37.5);
assert.equal(payload.lng, 127.0);

const presentPayload = buildChestFlyPayload(rows[0]!, "present");
assert.equal(presentPayload.origin, "present");

// prepareChestMapNavigation writes sessionStorage when window exists — skip in node.
assert.equal(typeof prepareChestMapNavigation, "function");

// --- Insert ↔ row round-trip for unsave heart ---
const insert = memberSaveInsertFromRow(ended);
assert.equal(insert.canonical_key, "seoul:99");
assert.equal(insert.item_kind, "event");
const local = memberSaveRowFromInsert(insert);
assert.equal(local.canonical_key, "seoul:99");
assert.ok(local.id.startsWith("local:"));

// Phase 8.6 — clubs slot enabled in MY ROOM rail + scene + panel contract
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MY_ROOM_PHASE7_ENABLED_IDS } from "../src/components/my-room/MyRoomFutureSlots.tsx";

assert.ok(MY_ROOM_PHASE7_ENABLED_IDS.includes("clubs"));
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rail = readFileSync(
  join(root, "src/components/my-room/MyRoomActionRail.tsx"),
  "utf8",
);
assert.ok(rail.includes('id: "clubs"'));
assert.ok(rail.includes("enabled: true"));
const scene = readFileSync(
  join(root, "src/components/my-room/MyRoomScene.tsx"),
  "utf8",
);
assert.ok(scene.includes("ClubShelfButton"));
const page = readFileSync(
  join(root, "src/components/my-room/MyRoomPage.tsx"),
  "utf8",
);
assert.ok(page.includes("MyClubsPanel"));
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
assert.ok(css.includes(".club-shelf"));
assert.ok(css.includes(".my-clubs-panel"));

console.log("smoke-my-room-chest: ok");
