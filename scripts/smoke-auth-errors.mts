/**
 * Phase 5.2 — Auth errors, returning vs new routing, nickname ownership.
 */
import assert from "node:assert/strict";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import { validateNickname } from "../src/lib/auth/nickname.ts";
import {
  classifyMemberOnboarding,
  markOnboardingSoftComplete,
  resolveOnboardingStep,
  resolvePostAuthPath,
} from "../src/lib/auth/onboarding.ts";
import { isRecoverableExchangeError } from "../src/lib/auth/oauth-callback.ts";
import {
  escapeIlikeExact,
  nicknameOwnedByOther,
  publicMemberLabel,
} from "../src/lib/auth/profile.ts";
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
const nickOnlyDb = {
  ...localOnly,
  avatar: null,
  avatarId: null,
  profileBasicsDone: false,
  persistedToDb: true,
};
const complete = { ...dbReady, onboardingCompleted: true };

// --- New vs returning vs interest-incomplete ---
assert.equal(classifyMemberOnboarding(null), "no_profile");
assert.equal(classifyMemberOnboarding(localOnly), "no_profile");
assert.equal(classifyMemberOnboarding(dbReady), "interest_incomplete");
assert.equal(classifyMemberOnboarding(complete), "complete");

// Local-only must NOT skip to interests (that skipped DB persist).
assert.equal(resolveOnboardingStep(localOnly, "u1"), "nickname");
assert.equal(resolveOnboardingStep(null, "u1"), "nickname");
// Returning with DB nick+avatar → interests (edit), not nickname restart.
assert.equal(resolveOnboardingStep(dbReady, "u1"), "interests");
// Partial DB: keep own nick, continue at avatar.
assert.equal(resolveOnboardingStep(nickOnlyDb, "u1"), "avatar");

// Post-auth: DB basics → map even without soft-complete (other browser / logout).
mem.clear();
assert.equal(resolvePostAuthPath(null, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/");
markOnboardingSoftComplete("u1");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/");
assert.equal(resolvePostAuthPath(complete, "u1"), "/");
// Soft-complete alone must never skip onboarding without DB.
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");

// --- Nickname ownership (keep own / block others) ---
assert.equal(nicknameOwnedByOther(null, "u1"), false);
assert.equal(nicknameOwnedByOther("u1", "u1"), false);
assert.equal(nicknameOwnedByOther("u2", "u1"), true);
assert.equal(escapeIlikeExact("a_b%c\\d"), "a\\_b\\%c\\\\d");

assert.equal(validateNickname("이음민트").ok, true);
assert.equal(validateNickname("a").ok, false);

console.log("smoke-auth-errors: ok");
