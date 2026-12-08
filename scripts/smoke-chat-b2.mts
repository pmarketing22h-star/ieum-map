/**
 * Phase 5.5.4 B2 — chat rate limit + trust sanitize (no live Preview DB).
 */
import assert from "node:assert/strict";
import {
  CHAT_RATE,
  checkAndConsumeChatRate,
  chatRateLimitMessage,
  resetChatRateLimitForTests,
} from "../src/lib/chat/rate-limit.ts";
import {
  mintServerChatMessage,
  toOpenChatFanout,
} from "../src/lib/chat/mint-message.ts";
import {
  stripOpenChatMessage,
  trustChatDisplay,
} from "../src/lib/auth/presence-trust.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";
import { sanitizeChatBody, MAX_CHAT_LENGTH } from "../src/lib/realtime/types.ts";

resetChatRateLimitForTests();

assert.equal(MAX_CHAT_LENGTH, 160);
assert.equal(CHAT_RATE.maxLength, 160);
assert.equal(CHAT_RATE.burst, 5);
assert.equal(CHAT_RATE.refillMs, 2000);
assert.equal(CHAT_RATE.dupWindowMs, 5000);
assert.equal(CHAT_RATE.repeatCount, 3);

assert.equal(sanitizeChatBody("   "), null);
assert.equal(sanitizeChatBody("  hi  there  "), "hi there");

const room = "room-smoke-b2";
const sess = "sess-smoke-b2";

assert.deepEqual(
  checkAndConsumeChatRate({ roomId: room, sessionId: sess, body: "   " }),
  { ok: false, reason: "blank" },
);
assert.equal(
  checkAndConsumeChatRate({
    roomId: room,
    sessionId: sess,
    body: "x".repeat(161),
  }).ok,
  false,
);

assert.equal(
  checkAndConsumeChatRate({ roomId: room, sessionId: sess, body: "hello" })
    .ok,
  true,
);
const dup = checkAndConsumeChatRate({
  roomId: room,
  sessionId: sess,
  body: "hello",
});
assert.equal(dup.ok, false);
if (!dup.ok) assert.equal(dup.reason, "dup");

resetChatRateLimitForTests();
for (let i = 0; i < CHAT_RATE.burst; i++) {
  const r = checkAndConsumeChatRate({
    roomId: room,
    sessionId: sess,
    body: `msg-${i}`,
  });
  assert.equal(r.ok, true, `burst slot ${i}`);
}
const flooded = checkAndConsumeChatRate({
  roomId: room,
  sessionId: sess,
  body: "overflow",
});
assert.equal(flooded.ok, false);
if (!flooded.ok) assert.equal(flooded.reason, "burst");

assert.match(chatRateLimitMessage("burst"), /채팅/);
assert.match(chatRateLimitMessage("dup"), /같은 메시지/);

const member = mintServerChatMessage({
  roomId: room,
  sessionId: sess,
  body: "member hi",
  memberUserId: "11111111-1111-1111-1111-111111111111",
  memberProfile: {
    nickname: "서버닉",
    avatar: DEFAULT_PIXEL_AVATAR,
  },
});
assert.ok(member);
assert.equal(member!.trustSource, "server");
assert.equal(member!.serverVerified, true);
assert.equal(member!.displayTier, "member");
assert.equal(member!.nickname, "서버닉");
assert.equal(member!.userId, "11111111-1111-1111-1111-111111111111");

const guest = mintServerChatMessage({
  roomId: room,
  sessionId: sess,
  body: "guest hi",
  guestNickname: "게스트닉",
});
assert.ok(guest);
assert.equal(guest!.displayTier, "guest");
assert.equal(guest!.userId, null);
assert.equal(guest!.nickname, "게스트닉");

const open = toOpenChatFanout(member!);
assert.equal(open.serverVerified, false);
assert.equal(open.trustSource, "open");
assert.equal(open.userId, null);
assert.equal(open.avatar, null);
assert.equal(open.displayTier, "guest");

const spoof = stripOpenChatMessage({
  id: "x",
  sessionId: "attacker",
  nickname: "victim-nick",
  body: "pwn",
  createdAt: Date.now(),
  userId: "11111111-1111-1111-1111-111111111111",
  avatar: member!.avatar,
  displayTier: "member",
  serverVerified: true,
  trustSource: "server",
});
assert.equal(spoof.serverVerified, false);
assert.equal(spoof.trustSource, "open");
assert.equal(spoof.userId, null);
assert.equal(spoof.displayTier, "guest");

const trustedOpen = trustChatDisplay(
  spoof,
  "11111111-1111-1111-1111-111111111111",
  "self-sess",
);
assert.equal(trustedOpen.displayTier, "guest");

const trustedServer = trustChatDisplay(
  member!,
  "11111111-1111-1111-1111-111111111111",
  sess,
);
assert.equal(trustedServer.displayTier, "member");
assert.equal(trustedServer.serverVerified, true);

console.log("smoke-chat-b2: ok");
