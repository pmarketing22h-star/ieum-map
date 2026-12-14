/**
 * Phase 3 — unit-level smoke for map presence counting + hub occupancy.
 * No mock occupantCount; empty when nobody joined.
 */
import assert from "node:assert/strict";
import {
  countsFromPresenceState,
  mapPresenceKey,
  parseMapPresenceKey,
} from "../src/lib/realtime/map-presence.ts";
import {
  hubAllOccupancies,
  hubJoin,
  hubLeave,
  hubSubscribeMapOccupancy,
} from "../src/lib/realtime/hub.ts";

const roomA = "smoke-room-a";
const roomB = "smoke-room-b";

// Clean slate via leave if prior runs left peers (unlikely in fresh process).
for (const id of [roomA, roomB]) {
  hubLeave(id, "s1");
  hubLeave(id, "s2");
}

assert.deepEqual(hubAllOccupancies(), {}, "empty hub → no active rooms");

const snaps: Record<string, number>[] = [];
const unsub = hubSubscribeMapOccupancy((c) => snaps.push({ ...c }));

hubJoin({
  roomId: roomA,
  sessionId: "s1",
  nickname: "a",
  avatarId: "mint",
  x: 1,
  y: 1,
  facing: 1,
});
assert.equal(hubAllOccupancies()[roomA], 1);
assert.ok(!hubAllOccupancies()[roomB]);

hubJoin({
  roomId: roomA,
  sessionId: "s2",
  nickname: "b",
  avatarId: "mint",
  x: 2,
  y: 2,
  facing: 1,
});
assert.equal(hubAllOccupancies()[roomA], 2);

hubLeave(roomA, "s1");
assert.equal(hubAllOccupancies()[roomA], 1);

hubLeave(roomA, "s2");
assert.equal(hubAllOccupancies()[roomA], undefined);
assert.ok(snaps.some((s) => (s[roomA] ?? 0) >= 1), "map listeners saw activity");
assert.ok(snaps.some((s) => !s[roomA]), "map listeners saw clear");

unsub();

// Presence state → unique sessionIds (multi-tab same session = 1)
const key1 = mapPresenceKey("sess-1", "tab-a");
const key2 = mapPresenceKey("sess-1", "tab-b");
const key3 = mapPresenceKey("sess-2", "tab-a");
assert.deepEqual(parseMapPresenceKey(key1), {
  sessionId: "sess-1",
  tabId: "tab-a",
});
const counts = countsFromPresenceState({
  [key1]: [{ roomId: roomA }],
  [key2]: [{ roomId: roomA }],
  [key3]: [{ roomId: roomA }],
  "viewer:xyz": [{ roomId: "" }],
});
assert.equal(counts[roomA], 2, "unique sessions, not tabs");
assert.ok(!counts["viewer"], "empty roomId ignored");

// Privacy: meta shape must not include sensitive fields in helper types —
// only roomId is read from metas above.

console.log("smoke-map-active-presence: ok");
