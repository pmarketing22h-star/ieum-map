/**
 * Phase 5.5.4 B2 / B2.2 A / B2.2 F — chat rate limit, trust, schema, dedupe, receive.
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
  toChatBroadcastSignal,
  toOpenChatFanout,
} from "../src/lib/chat/mint-message.ts";
import {
  chatTrustRank,
  rememberChatMessage,
} from "../src/lib/chat/chat-dedupe.ts";
import { isDbMemberChatTrustEnabled } from "../src/lib/chat/db-trust.ts";
import {
  isMissingSenderUserIdColumnError,
  resetSenderUserIdColumnStateForTests,
} from "../src/lib/chat/messages-schema.ts";
import {
  stripOpenChatMessage,
  trustChatDisplay,
} from "../src/lib/auth/presence-trust.ts";
import { messageRowToChatMessage } from "../src/lib/realtime/messages.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";
import { sanitizeChatBody, MAX_CHAT_LENGTH } from "../src/lib/realtime/types.ts";

resetChatRateLimitForTests();
resetSenderUserIdColumnStateForTests();

assert.equal(MAX_CHAT_LENGTH, 160);
assert.equal(CHAT_RATE.burst, 5);
assert.equal(CHAT_RATE.refillMs, 2000);
// B2.2 F — gate ON after receive harden + Preview UUID verify
assert.equal(isDbMemberChatTrustEnabled(), true);

assert.equal(sanitizeChatBody("   "), null);

const room = "room-smoke-b2";
const sess = "sess-smoke-b2";
const memberUid = "11111111-1111-1111-1111-111111111111";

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
assert.match(chatRateLimitMessage("burst"), /채팅/);

const member = mintServerChatMessage({
  roomId: room,
  sessionId: sess,
  body: "member hi",
  memberUserId: memberUid,
  memberProfile: { nickname: "서버닉", avatar: DEFAULT_PIXEL_AVATAR },
});
assert.ok(member);
assert.equal(member!.displayTier, "member");

const open = toOpenChatFanout(member!);
assert.equal(open.userId, null);
assert.equal(open.trustSource, "open");

// G-1: signal helper stays body-free; runtime no longer sends/consumes it.
const signal = toChatBroadcastSignal(member!, room);
assert.equal(signal.id, member!.id);
assert.equal(signal.roomId, room);
assert.equal("body" in signal, false);
assert.equal("userId" in signal, false);
assert.equal("nickname" in signal, false);
assert.equal("serverVerified" in signal, false);

const spoof = stripOpenChatMessage({
  ...member!,
  serverVerified: true,
  trustSource: "server",
});
assert.equal(spoof.displayTier, "guest");
assert.equal(spoof.userId, null);

// Missing-column detection: must name sender_user_id; generic errors ≠ absent
assert.equal(
  isMissingSenderUserIdColumnError({
    code: "PGRST204",
    message: 'Could not find the "sender_user_id" column of "messages"',
  }),
  true,
);
assert.equal(
  isMissingSenderUserIdColumnError({
    code: "42501",
    message: "permission denied for table messages",
  }),
  false,
);

// Gate ON + non-null sender → member (DB path)
const dbRow = messageRowToChatMessage(
  {
    id: "msg-1",
    room_id: room,
    session_id: sess,
    nickname: "서버닉",
    body: "hi",
    created_at: new Date().toISOString(),
    sender_user_id: memberUid,
  },
  room,
);
assert.ok(dbRow);
assert.equal(dbRow!.trustSource, "db");
assert.equal(dbRow!.displayTier, "member");
assert.equal(dbRow!.userId, memberUid);

// Wrong room_id → reject
assert.equal(
  messageRowToChatMessage(
    {
      id: "msg-wrong",
      room_id: "other-room",
      session_id: sess,
      nickname: "x",
      body: "nope",
      created_at: new Date().toISOString(),
      sender_user_id: memberUid,
    },
    room,
  ),
  null,
);

// NULL sender → guest even with gate ON (no nick-only trust)
const guestDb = messageRowToChatMessage(
  {
    id: "msg-guest",
    room_id: room,
    session_id: sess,
    nickname: "게스트닉",
    body: "guest",
    created_at: new Date().toISOString(),
    sender_user_id: null,
  },
  room,
);
assert.ok(guestDb);
assert.equal(guestDb!.displayTier, "guest");
assert.equal(guestDb!.userId, null);

const trustedDb = trustChatDisplay(dbRow!, null, sess);
assert.equal(trustedDb.displayTier, "member");
assert.equal(trustedDb.userId, memberUid);

// Open network path never becomes member via trustChatDisplay
const openDisplay = trustChatDisplay(
  {
    ...member!,
    trustSource: "open",
    serverVerified: true,
  },
  null,
  "other-sess",
);
assert.equal(openDisplay.displayTier, "guest");
assert.equal(openDisplay.userId, null);

// Dedupe: open first, then verified DB upgrades; open must not overwrite server
let msgs = [] as ReturnType<typeof rememberChatMessage>["messages"];
let r = rememberChatMessage(msgs, open);
assert.equal(r.result, "added");
msgs = r.messages;
r = rememberChatMessage(msgs, { ...dbRow!, id: open.id });
assert.equal(r.result, "upgraded");
msgs = r.messages;
assert.equal(msgs[0]!.trustSource, "db");
assert.equal(msgs[0]!.displayTier, "member");

r = rememberChatMessage([], member!);
msgs = r.messages;
r = rememberChatMessage(msgs, { ...open, id: member!.id });
assert.equal(r.result, "ignored");
assert.equal(msgs[0]!.trustSource, "server");
assert.ok(chatTrustRank(member!) > chatTrustRank(open));
assert.ok(chatTrustRank(dbRow!) > chatTrustRank(open));

r = rememberChatMessage(msgs, stripOpenChatMessage({ ...member!, id: member!.id }));
assert.equal(r.result, "ignored");

console.log("smoke-chat-b2: ok");
