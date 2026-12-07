/**
 * Phase 5.1.1 — Auth/OAuth error copy + public label (no live Google required).
 */
import assert from "node:assert/strict";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import { resolvePostAuthPath } from "../src/lib/auth/onboarding.ts";
import { publicMemberLabel } from "../src/lib/auth/profile.ts";

assert.match(
  mapAuthErrorMessage({ message: "Unsupported provider: provider is not enabled" }),
  /Google/,
);
assert.match(
  mapAuthErrorMessage({ message: "redirect_uri_mismatch" }),
  /리다이렉트/,
);
assert.match(
  mapAuthErrorMessage({ message: "access_denied" }),
  /취소/,
);
assert.match(
  mapAuthErrorMessage(new Error("Supabase env missing")),
  /환경 변수/,
);

// Never surface email-looking strings as public labels.
const label = publicMemberLabel(null, "abcd-efgh-ijkl", {
  id: "abcd-efgh-ijkl",
  app_metadata: {},
  user_metadata: { email: "secret@gmail.com", full_name: "Pixel Mina" },
  aud: "authenticated",
  created_at: "",
} as never);
assert.equal(label, "Pixel Mina");
assert.ok(!label.includes("@"));

assert.equal(
  resolvePostAuthPath({ userId: "u1", nickname: "a", avatarId: "mint", onboardingCompleted: true }, "u1"),
  "/",
);
assert.equal(
  resolvePostAuthPath({ userId: "u1", nickname: "a", avatarId: "mint", onboardingCompleted: false }, "u1"),
  "/onboarding",
);

console.log("smoke-auth-errors: ok");
