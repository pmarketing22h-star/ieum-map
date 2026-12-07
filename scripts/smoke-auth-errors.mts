/**
 * Phase 5.1 — Auth error copy mapping (no live Supabase Auth required).
 */
import assert from "node:assert/strict";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";

assert.match(
  mapAuthErrorMessage({ message: "email rate limit exceeded", code: "over_email_send_rate_limit" }),
  /메일 발송/,
);
assert.match(
  mapAuthErrorMessage({ message: "Email address not authorized", code: "email_address_not_authorized" }),
  /팀 멤버|SMTP/,
);
assert.match(
  mapAuthErrorMessage({ message: "Invalid login credentials" }),
  /이메일 또는 비밀번호/,
);
assert.match(
  mapAuthErrorMessage({ message: "User already registered" }),
  /이미 가입/,
);
assert.match(
  mapAuthErrorMessage({ message: "Email not confirmed" }),
  /이메일 인증/,
);
assert.match(
  mapAuthErrorMessage(new Error("Supabase env missing")),
  /환경 변수/,
);

console.log("smoke-auth-errors: ok");
