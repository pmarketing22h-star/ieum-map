/**
 * Phase 5.2–5.4 — Auth routing, nickname ownership, interest + bio validation.
 */
import assert from "node:assert/strict";
import { BIO_MAX, validateBio } from "../src/lib/auth/bio.ts";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import { roomIdentityFromMember } from "../src/lib/auth/room-identity.ts";
import {
  INTEREST_CATALOG,
  MIN_INTERESTS,
  normalizeInterestSlugs,
  validateInterestSelection,
} from "../src/lib/auth/interests.ts";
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

assert.equal(classifyMemberOnboarding(null), "no_profile");
assert.equal(classifyMemberOnboarding(localOnly), "no_profile");
assert.equal(classifyMemberOnboarding(dbReady), "interest_incomplete");
assert.equal(classifyMemberOnboarding(complete), "complete");

assert.equal(resolveOnboardingStep(localOnly, "u1"), "nickname");
assert.equal(resolveOnboardingStep(null, "u1"), "nickname");
assert.equal(resolveOnboardingStep(dbReady, "u1"), "interests");
assert.equal(resolveOnboardingStep(nickOnlyDb, "u1"), "avatar");

// Phase 5.3: interest_incomplete must go to onboarding (not map).
mem.clear();
assert.equal(resolvePostAuthPath(null, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/onboarding");
markOnboardingSoftComplete("u1");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(complete, "u1"), "/");
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");

assert.equal(nicknameOwnedByOther(null, "u1"), false);
assert.equal(nicknameOwnedByOther("u1", "u1"), false);
assert.equal(nicknameOwnedByOther("u2", "u1"), true);
assert.equal(escapeIlikeExact("a_b%c\\d"), "a\\_b\\%c\\\\d");

assert.equal(validateNickname("이음민트").ok, true);
assert.equal(validateNickname("a").ok, false);

assert.equal(INTEREST_CATALOG.length, 24);
assert.equal(MIN_INTERESTS, 3);
assert.equal(validateInterestSelection(["cafe", "music"]).ok, false);
assert.equal(
  validateInterestSelection(["cafe", "music", "festival"]).ok,
  true,
);
assert.equal(
  validateInterestSelection(["cafe", "music", "not_a_tag"]).reason,
  "invalid",
);
assert.deepEqual(normalizeInterestSlugs(["cafe", "cafe", " music "]), [
  "cafe",
  "music",
]);
assert.ok(INTEREST_CATALOG.some((t) => t.slug === "popup_store"));
assert.ok(INTEREST_CATALOG.some((t) => t.labelKo === "팝업스토어"));

assert.equal(validateBio("").ok, true);
assert.equal(validateBio("  ").value, null);
assert.equal(validateBio("안녕하세요").ok, true);
assert.equal(validateBio("x".repeat(BIO_MAX)).ok, true);
assert.equal(validateBio("x".repeat(BIO_MAX + 1)).ok, false);
assert.equal(BIO_MAX, 160);

const memberActor = roomIdentityFromMember("uid-1", complete);
assert.ok(memberActor);
assert.equal(memberActor?.kind, "member");
assert.equal(memberActor?.nickname, "이음민트");
assert.equal(memberActor?.userId, "uid-1");
// Phase 5.4.3 — full avatar_json carried; never drop for palette-only look.
assert.ok(memberActor?.avatar);
assert.equal(memberActor?.avatar?.hairStyle, DEFAULT_PIXEL_AVATAR.hairStyle);
assert.equal(memberActor?.avatar?.outfit, DEFAULT_PIXEL_AVATAR.outfit);
assert.equal(memberActor?.avatar?.accessory, DEFAULT_PIXEL_AVATAR.accessory);
assert.equal(roomIdentityFromMember("uid-1", null), null);
assert.equal(
  roomIdentityFromMember("uid-1", { ...complete, nickname: null, avatar: null }),
  null,
);

const customAvatar = {
  ...DEFAULT_PIXEL_AVATAR,
  hairStyle: "spiky" as const,
  outfit: "hoodie" as const,
  accessory: "glasses" as const,
};
const customActor = roomIdentityFromMember("uid-2", {
  ...complete,
  avatar: customAvatar,
});
assert.equal(customActor?.avatar?.hairStyle, "spiky");
assert.equal(customActor?.avatar?.outfit, "hoodie");
assert.equal(customActor?.avatar?.accessory, "glasses");

console.log("smoke-auth-errors: ok");
