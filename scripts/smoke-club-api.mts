/**
 * Phase 8.2 — Club API error mapping + body/auth guards (no live Supabase).
 */
import assert from "node:assert/strict";
import {
  extractClubErrorCode,
  mapClubError,
  mapClubErrorCode,
} from "../src/lib/clubs/errors.ts";
import {
  parseAdminBody,
  parseClubChatBody,
  parseClubListQuery,
  parseClubMessagesQuery,
  parseClubUuid,
  parseCreateClubBody,
  parseJoinBody,
  parseResolveBody,
  parseUserIdBody,
} from "../src/lib/clubs/validate.ts";
import { resolveRequestAuth } from "../src/lib/auth/verify-request-user.ts";

// --- Error code → Korean + status ---
const mustMap: Array<[string, number, RegExp]> = [
  ["club_full", 409, /정원/],
  ["club_create_cap_3", 409, /3개/],
  ["club_join_cap_10", 409, /10개/],
  ["club_join_request_user_pending_cap_10", 429, /10개/],
  ["club_join_request_club_pending_cap_50", 429, /가득/],
  ["club_join_request_reject_cooldown_24h", 429, /24시간/],
  ["club_join_request_rate_20_per_24h", 429, /20회/],
  ["club_host_must_delegate_or_end", 403, /위임|종료/],
  ["club_not_active", 409, /종료|이용/],
  ["club_not_authenticated", 401, /로그인/],
  ["club_onboarding_required", 403, /온보딩/],
  ["club_admins_max_2", 409, /관리자/],
  ["club_host_required", 403, /호스트/],
  ["club_host_admin_required", 403, /호스트|관리자/],
  ["club_already_member", 409, /이미/],
  ["club_join_request_pending", 409, /대기/],
  ["club_approvee_onboarding_required", 409, /온보딩/],
  ["club_schema_missing", 503, /014|015/],
  ["club_chat_blank", 400, /입력/],
  ["club_chat_too_long", 400, /160/],
  ["club_chat_read_only", 403, /종료|읽기|기록/],
  ["club_chat_rate_burst", 429, /빨라요|기다려/],
  ["club_chat_rate_user_burst", 429, /빨라요|기다려/],
  ["club_chat_rate_dup", 429, /같은 메시지/],
  ["club_chat_rate_repeat", 429, /같은 말/],
];

for (const [code, status, re] of mustMap) {
  const mapped = mapClubErrorCode(code);
  assert.equal(mapped.code, code, code);
  assert.equal(mapped.status, status, `${code} status`);
  assert.match(mapped.message, re, `${code} ko`);
}

assert.equal(
  extractClubErrorCode({
    message: 'new row violates check constraint "clubs_name_len"',
  }),
  "club_name_invalid",
);
assert.equal(
  extractClubErrorCode({
    message: "Could not find the function public.create_club",
    code: "PGRST202",
  }),
  "club_schema_missing",
);
assert.equal(
  extractClubErrorCode({
    message: "club_full",
    code: "54000",
  }),
  "club_full",
);

const fromRpc = mapClubError({
  message: "club_host_must_delegate_or_end",
  code: "42501",
});
assert.equal(fromRpc.code, "club_host_must_delegate_or_end");
assert.equal(fromRpc.status, 403);

// --- Create body allowlist (ignore host spoof fields) ---
const forged = parseCreateClubBody({
  name: "한강카페모임",
  intro: "주말마다 카페 투어",
  region_sido: "seoul",
  join_mode: "open",
  capacity: 20,
  tag_slugs: ["cafe", "dessert"],
  host_user_id: "11111111-1111-4111-8111-111111111111",
  member_count: 99,
  status: "ended",
});
assert.ok(!("error" in forged));
if (!("error" in forged)) {
  assert.equal(forged.name, "한강카페모임");
  assert.equal(forged.capacity, 20);
  assert.deepEqual(forged.tag_slugs, ["cafe", "dessert"]);
  assert.equal("host_user_id" in forged, false);
  assert.equal("member_count" in forged, false);
}

assert.equal(
  ("error" in parseCreateClubBody({
    name: "a",
    intro: "소개",
    region_sido: "seoul",
    join_mode: "open",
    capacity: 20,
    tag_slugs: ["cafe"],
  })) as boolean,
  true,
);

assert.equal(
  (
    parseCreateClubBody({
      name: "한강카페모임",
      intro: "소개",
      region_sido: "seoul",
      join_mode: "open",
      capacity: 15,
      tag_slugs: ["cafe"],
    }) as { code?: string }
  ).code,
  "club_capacity_invalid",
);

assert.equal(
  (
    parseCreateClubBody({
      name: "한강카페모임",
      intro: "소개",
      region_sido: "online",
      region_sigungu: "강남구",
      join_mode: "open",
      capacity: 10,
      tag_slugs: ["cafe"],
    }) as { code?: string }
  ).code,
  "club_region_sigungu_invalid",
);

assert.equal(
  (
    parseCreateClubBody({
      name: "한강카페모임",
      intro: "소개",
      region_sido: "seoul",
      join_mode: "open",
      capacity: 10,
      tag_slugs: ["cafe", "not_a_real_tag"],
    }) as { code?: string }
  ).code,
  "club_invalid_interest_tags",
);

assert.equal(
  (
    parseCreateClubBody({
      name: "한강카페모임",
      intro: "소개",
      region_sido: "seoul",
      join_mode: "open",
      capacity: 10,
      tag_slugs: ["cafe"],
      cover_interest_slug: "music",
    }) as { code?: string }
  ).code,
  "club_cover_must_be_one_of_tags",
);

// --- Join / resolve / admin bodies ---
assert.deepEqual(parseJoinBody(null), { message: null });
assert.equal(
  (parseJoinBody({ message: "x".repeat(121) }) as { code?: string }).code,
  "club_join_message_invalid",
);
assert.equal(
  (parseResolveBody({}) as { code?: string }).code,
  "club_approve_required",
);
assert.deepEqual(parseResolveBody({ approve: true }), { approve: true });
assert.equal(
  (parseResolveBody({ approve: null }) as { code?: string }).code,
  "club_approve_required",
);

const adminOk = parseAdminBody({
  userId: "11111111-1111-4111-8111-111111111111",
  makeAdmin: true,
});
assert.ok(!("error" in adminOk));
assert.equal(
  (parseAdminBody({
    userId: "11111111-1111-4111-8111-111111111111",
  }) as { code?: string }).code,
  "club_make_admin_required",
);

assert.equal(
  typeof parseUserIdBody(
    { userId: "11111111-1111-4111-8111-111111111111" },
    "userId",
    "club_kick_user_required",
    "내보낼 멤버를 지정해 주세요.",
  ),
  "string",
);
assert.equal(
  (
    parseClubUuid("not-a-uuid") as { code?: string }
  ).code,
  "club_id_invalid",
);

const listQ = parseClubListQuery(
  new URL("http://localhost/api/clubs?page=2&limit=50&region_sido=seoul&mine=1&q=cafe"),
);
assert.equal(listQ.page, 2);
assert.equal(listQ.limit, 20); // capped
assert.equal(listQ.region_sido, "seoul");
assert.equal(listQ.mine, true);
assert.equal(listQ.q, "cafe");

// --- Club chat body / cursor (Phase 8.5.2) ---
assert.equal(
  (parseClubChatBody({ body: "  " }) as { code?: string }).code,
  "club_chat_blank",
);
assert.equal(
  (parseClubChatBody({ body: "x".repeat(161) }) as { code?: string }).code,
  "club_chat_too_long",
);
const chatOk = parseClubChatBody({
  body: "  안녕  ",
  sender_user_id: "spoof",
  id: "client-id",
});
assert.ok(!("error" in chatOk));
if (!("error" in chatOk)) {
  assert.equal(chatOk.body, "안녕");
}

const msgQ = parseClubMessagesQuery(
  new URL(
    "http://localhost/api/clubs/x/messages?limit=99&before_created_at=2026-01-01T00:00:00Z&before_id=11111111-1111-4111-8111-111111111111",
  ),
);
assert.equal(msgQ.limit, 50); // clamped
assert.equal(msgQ.beforeCreatedAt, "2026-01-01T00:00:00Z");
assert.equal(msgQ.beforeId, "11111111-1111-4111-8111-111111111111");

// --- Auth guards: guest vs bad Bearer (same contract as rooms create) ---
{
  const guestReq = new Request("http://localhost/api/clubs", { method: "POST" });
  const guestAuth = await resolveRequestAuth(guestReq);
  assert.equal(guestAuth.status, "guest");

  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJub25lIn0.e30.";
  const badJwtReq = new Request("http://localhost/api/clubs", {
    method: "POST",
    headers: { Authorization: "Bearer not-a-real-jwt" },
  });
  const badAuth = await resolveRequestAuth(badJwtReq);
  assert.equal(badAuth.status, "invalid");
}

console.log("smoke-club-api: ok");
