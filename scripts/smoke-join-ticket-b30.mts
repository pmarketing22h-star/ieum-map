/**
 * Phase 5.5.4 B3-0 — join ticket HMAC mint/verify vectors.
 * Fail-closed utils only — does not hit room enter/presence APIs.
 */
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

import {
  IEUM_JOIN_SECRET_ENV,
  JOIN_TICKET_REPLAY_LIMITATION,
  JOIN_TICKET_TTL_SEC,
  JOIN_TICKET_VERSION,
  PRESENCE_HEARTBEAT_INTERVAL_SEC,
  PRESENCE_SESSION_SOFT_TTL_SEC,
  describeJoinSecretGeneration,
  getJoinSecret,
  isJoinSecretConfigured,
  mintJoinTicket,
  setJoinSecretForTests,
  verifyJoinTicket,
} from "../src/lib/join/index.ts";

const TEST_SECRET = randomBytes(32).toString("base64url");
assert.ok(Buffer.byteLength(TEST_SECRET, "utf8") >= 32);

// Isolate from ambient env.
delete process.env[IEUM_JOIN_SECRET_ENV];
setJoinSecretForTests(null);

assert.equal(isJoinSecretConfigured(), false);
assert.equal(getJoinSecret(), null);
assert.equal(
  mintJoinTicket({
    roomId: "r1",
    sessionId: "s1",
    kind: "guest",
  }),
  null,
);
assert.deepEqual(
  verifyJoinTicket({ ticket: "a.b", expectedRoomId: "r1" }),
  { ok: false, reason: "missing_secret" },
);

// Short secret rejected.
setJoinSecretForTests("too-short");
assert.equal(isJoinSecretConfigured(), false);

setJoinSecretForTests(TEST_SECRET);
assert.equal(isJoinSecretConfigured(), true);
assert.ok(getJoinSecret());

assert.equal(JOIN_TICKET_VERSION, 1);
assert.equal(JOIN_TICKET_TTL_SEC, 7200);
assert.equal(PRESENCE_HEARTBEAT_INTERVAL_SEC, 20);
assert.equal(PRESENCE_SESSION_SOFT_TTL_SEC, 60);
assert.match(JOIN_TICKET_REPLAY_LIMITATION, /presence_sessions/);
assert.match(describeJoinSecretGeneration(), /IEUM_JOIN_SECRET/);
assert.equal(describeJoinSecretGeneration().includes(TEST_SECRET), false);

const room = "room-b30";
const sess = "sess-b30";
const memberUid = "11111111-1111-4111-8111-111111111111";
const now = 1_700_000_000;

const guestTicket = mintJoinTicket({
  roomId: room,
  sessionId: sess,
  kind: "guest",
  nowSec: now,
  jti: "jti-guest-1",
});
assert.ok(guestTicket);
assert.match(guestTicket!, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);

const guestOk = verifyJoinTicket({
  ticket: guestTicket!,
  expectedRoomId: room,
  expectedSessionId: sess,
  nowSec: now + 10,
});
assert.equal(guestOk.ok, true);
if (guestOk.ok) {
  assert.equal(guestOk.claims.v, 1);
  assert.equal(guestOk.claims.kind, "guest");
  assert.equal(guestOk.claims.userId, null);
  assert.equal(guestOk.claims.guestId, sess);
  assert.equal(guestOk.claims.roomId, room);
  assert.equal(guestOk.claims.sessionId, sess);
  assert.equal(guestOk.claims.jti, "jti-guest-1");
  assert.equal(guestOk.claims.exp, now + JOIN_TICKET_TTL_SEC);
}

const memberTicket = mintJoinTicket({
  roomId: room,
  sessionId: sess,
  kind: "member",
  userId: memberUid,
  nowSec: now,
  jti: "jti-member-1",
});
assert.ok(memberTicket);
const memberOk = verifyJoinTicket({
  ticket: memberTicket!,
  expectedRoomId: room,
  expectedSessionId: sess,
  nowSec: now,
});
assert.equal(memberOk.ok, true);
if (memberOk.ok) {
  assert.equal(memberOk.claims.kind, "member");
  assert.equal(memberOk.claims.userId, memberUid);
  assert.equal(memberOk.claims.guestId, null);
}

// Member mint without userId fails.
assert.equal(
  mintJoinTicket({
    roomId: room,
    sessionId: sess,
    kind: "member",
    nowSec: now,
  }),
  null,
);

// Tamper payload (flip a char in payload segment).
const [p0, s0] = guestTicket!.split(".");
const flipped =
  (p0[0] === "A" ? "B" : "A") + p0.slice(1);
const tampered = `${flipped}.${s0}`;
assert.deepEqual(
  verifyJoinTicket({ ticket: tampered, expectedRoomId: room, nowSec: now }),
  { ok: false, reason: "bad_mac" },
);

// Tamper signature.
const badSig = `${p0}.${s0.slice(0, -1)}${s0.endsWith("a") ? "b" : "a"}`;
assert.deepEqual(
  verifyJoinTicket({ ticket: badSig, expectedRoomId: room, nowSec: now }),
  { ok: false, reason: "bad_mac" },
);

// Expiry (beyond skew).
assert.deepEqual(
  verifyJoinTicket({
    ticket: guestTicket!,
    expectedRoomId: room,
    nowSec: now + JOIN_TICKET_TTL_SEC + 31,
  }),
  { ok: false, reason: "expired" },
);
// Within skew still OK.
assert.equal(
  verifyJoinTicket({
    ticket: guestTicket!,
    expectedRoomId: room,
    nowSec: now + JOIN_TICKET_TTL_SEC + 10,
  }).ok,
  true,
);

// Wrong room.
assert.deepEqual(
  verifyJoinTicket({
    ticket: guestTicket!,
    expectedRoomId: "other-room",
    nowSec: now,
  }),
  { ok: false, reason: "wrong_room" },
);

// Wrong session bind.
assert.deepEqual(
  verifyJoinTicket({
    ticket: guestTicket!,
    expectedRoomId: room,
    expectedSessionId: "other-sess",
    nowSec: now,
  }),
  { ok: false, reason: "wrong_session" },
);

// Bad format.
assert.deepEqual(
  verifyJoinTicket({ ticket: "not-a-ticket", expectedRoomId: room }),
  { ok: false, reason: "bad_format" },
);
assert.deepEqual(
  verifyJoinTicket({ ticket: "", expectedRoomId: room }),
  { ok: false, reason: "bad_format" },
);

// Forge with wrong secret.
const forgedPayload = Buffer.from(
  JSON.stringify({
    v: 1,
    roomId: room,
    sessionId: sess,
    kind: "member",
    userId: memberUid,
    guestId: null,
    iat: now,
    exp: now + 3600,
    jti: "forged",
  }),
  "utf8",
)
  .toString("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/g, "");
const forgedSig = createHmac("sha256", "different-secret-value-32bytes!!")
  .update(forgedPayload, "utf8")
  .digest("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/g, "");
assert.deepEqual(
  verifyJoinTicket({
    ticket: `${forgedPayload}.${forgedSig}`,
    expectedRoomId: room,
    nowSec: now,
  }),
  { ok: false, reason: "bad_mac" },
);

// Bad version (valid MAC under test secret, wrong v).
const badVerObj = {
  v: 99,
  roomId: room,
  sessionId: sess,
  kind: "guest",
  userId: null,
  guestId: sess,
  iat: now,
  exp: now + 3600,
  jti: "bad-ver",
};
const badVerPayload = Buffer.from(JSON.stringify(badVerObj), "utf8")
  .toString("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/g, "");
const badVerSig = createHmac("sha256", TEST_SECRET)
  .update(badVerPayload, "utf8")
  .digest("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/g, "");
assert.deepEqual(
  verifyJoinTicket({
    ticket: `${badVerPayload}.${badVerSig}`,
    expectedRoomId: room,
    nowSec: now,
  }),
  { ok: false, reason: "bad_version" },
);

// Member subject missing userId (valid MAC) → bad_subject.
const badSub = {
  v: 1,
  roomId: room,
  sessionId: sess,
  kind: "member",
  userId: null,
  guestId: null,
  iat: now,
  exp: now + 3600,
  jti: "bad-sub",
};
const badSubPayload = Buffer.from(JSON.stringify(badSub), "utf8")
  .toString("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/g, "");
const badSubSig = createHmac("sha256", TEST_SECRET)
  .update(badSubPayload, "utf8")
  .digest("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/g, "");
assert.deepEqual(
  verifyJoinTicket({
    ticket: `${badSubPayload}.${badSubSig}`,
    expectedRoomId: room,
    nowSec: now,
  }),
  { ok: false, reason: "bad_subject" },
);

// Secret must never appear in ticket string.
assert.equal(guestTicket!.includes(TEST_SECRET), false);
assert.equal(memberTicket!.includes(TEST_SECRET), false);

setJoinSecretForTests(null);
delete process.env[IEUM_JOIN_SECRET_ENV];

console.log("smoke-join-ticket-b30: ok");
