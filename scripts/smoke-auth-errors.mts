/**
 * Phase 5.2 — Auth errors, routing, DB-gated onboarding steps.
 */
import assert from "node:assert/strict";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import { validateNickname } from "../src/lib/auth/nickname.ts";
import {
  markOnboardingSoftComplete,
  resolveOnboardingStep,
  resolvePostAuthPath,
} from "../src/lib/auth/onboarding.ts";
import { isRecoverableExchangeError } from "../src/lib/auth/oauth-callback.ts";
import { publicMemberLabel } from "../src/lib/auth/profile.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";

const mem = new Map<string, string>();
(
  globalThis as unknown as {
    localStorage: Storage;
    window: { localStorage: Storage };
  }
).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    mem.set(k, String(v));
  },
  removeItem: (k: string) => {
    mem.delete(k);
  },
  clear: () => mem.clear(),
  key: () => null,
  get length() {
    return mem.size;
  },
} as Storage;
(globalThis as unknown as { window: { localStorage: Storage } }).window = {
  localStorage: (
    globalThis as unknown as { localStorage: Storage }
  ).localStorage,
};

assert.match(
  mapAuthErrorMessage({ message: "Unsupported provider: provider is not enabled" }),
  /Google/,
);
assert.equal(
  isRecoverableExchangeError({ message: "Invalid grant: code already used" }),
  true,
);

const label = publicMemberLabel(null, "abcd-efgh-ijkl", {
  id: "abcd-efgh-ijkl",
  app_metadata: {},
  user_metadata: { email: "secret@gmail.com", full_name: "Pixel Mina" },
  aud: "authenticated",
  created_at: "",
} as never);
assert.equal(label, "Pixel Mina");

const localOnly = {
  userId: "u1",
  nickname: "이음민트",
  avatarId: "mint" as string | null,
  avatar: DEFAULT_PIXEL_AVATAR,
  bio: null,
  onboardingCompleted: false,
  profileBasicsDone: true,
  persistedToDb: false,
};

const dbReady = { ...localOnly, persistedToDb: true };

// Local-only must NOT skip to interests (that skipped DB persist).
assert.equal(resolveOnboardingStep(localOnly, "u1"), "nickname");
assert.equal(resolveOnboardingStep(dbReady, "u1"), "interests");

mem.clear();
markOnboardingSoftComplete("u1");
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/");

assert.equal(validateNickname("이음민트").ok, true);
assert.equal(validateNickname("a").ok, false);

console.log("smoke-auth-errors: ok");
