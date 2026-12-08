/**
 * Phase 5.5.4 B2 / B2.2 A — chat rate limit, trust, schema detect, dedupe.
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
assert.equal(isDbMemberChatTrustEnabled(), false);

assert.equal(sanitizeChatBody("   "), null);

const room = "room-smoke-b2";
const sess = "sess-smoke-b2";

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
  memberUserId: "11111111-1111-1111-1111-111111111111",
  memberProfile: { nickname: "서버닉", avatar: DEFAULT_PIXEL_AVATAR },
});
assert.ok(member);
assert.equal(member!.displayTier, "member");

const open = toOpenChatFanout(member!);
assert.equal(open.userId, null);
assert.equal(open.trustSource, "open");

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
assert.equal(
  isMissingSenderUserIdColumnError({
    code: "42703",
    message: 'column "host_token_hash" of relation "rooms" does not exist',
  }),
  false,
);

// DB row mapping with gate OFF → guest even if sender present
const dbRow = messageRowToChatMessage({
  id: "msg-1",
  session_id: sess,
  nickname: "서버닉",
  body: "hi",
  created_at: new Date().toISOString(),
  sender_user_id: "11111111-1111-1111-1111-111111111111",
});
assert.equal(dbRow.trustSource, "db");
assert.equal(dbRow.displayTier, "guest");
assert.equal(dbRow.userId, null);

const trustedDb = trustChatDisplay(dbRow, null, sess);
assert.equal(trustedDb.displayTier, "guest");

// Dedupe: open first, then verified DB (gate still off → db guest rank 10 > open 0)
let msgs = [] as ReturnType<typeof rememberChatMessage>["messages"];
let r = rememberChatMessage(msgs, open);
assert.equal(r.result, "added");
msgs = r.messages;
r = rememberChatMessage(msgs, { ...dbRow, id: open.id });
assert.equal(r.result, "upgraded");
msgs = r.messages;
assert.equal(msgs[0]!.trustSource, "db");

// Server self beats open; open must not overwrite server
r = rememberChatMessage([], member!);
msgs = r.messages;
r = rememberChatMessage(msgs, { ...open, id: member!.id });
assert.equal(r.result, "ignored");
assert.equal(msgs[0]!.trustSource, "server");
assert.ok(chatTrustRank(member!) > chatTrustRank(open));

// Verified server never overwritten by open (already tested)
r = rememberChatMessage(msgs, stripOpenChatMessage({ ...member!, id: member!.id }));
assert.equal(r.result, "ignored");

console.log("smoke-chat-b2: ok");
