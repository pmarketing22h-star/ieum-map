/**
 * Phase 5.1.2 / 5.2 — Auth/OAuth errors, public label, onboarding path, nickname, avatar.
 */
import assert from "node:assert/strict";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import { validateNickname } from "../src/lib/auth/nickname.ts";
import {
  hasProfileBasics,
  markOnboardingSoftComplete,
  resolvePostAuthPath,
} from "../src/lib/auth/onboarding.ts";
import { isRecoverableExchangeError } from "../src/lib/auth/oauth-callback.ts";
import { publicMemberLabel } from "../src/lib/auth/profile.ts";
import { guestAvatarIdFromConfig } from "../src/lib/avatar/palette.ts";
import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
  randomPixelAvatar,
} from "../src/lib/avatar/random.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";

// Minimal localStorage for soft-complete routing tests (Node).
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
assert.match(
  mapAuthErrorMessage({ message: "redirect_uri_mismatch" }),
  /리다이렉트/,
);
assert.match(
  mapAuthErrorMessage({ message: "access_denied" }),
  /취소/,
);
assert.match(
  mapAuthErrorMessage({
    message: "PKCE code verifier not found in storage",
    name: "AuthPKCECodeVerifierMissingError",
  }),
  /확인 코드|로그인/,
);
assert.match(
  mapAuthErrorMessage(new Error("Supabase env missing")),
  /환경 변수/,
);

assert.equal(
  isRecoverableExchangeError({
    message: "PKCE code verifier not found in storage. (AuthPKCECodeVerifierMissingError)",
  }),
  true,
);
assert.equal(
  isRecoverableExchangeError({ message: "Invalid grant: code already used" }),
  true,
);
assert.equal(isRecoverableExchangeError({ message: "network down" }), false);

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

const incomplete = {
  userId: "u1",
  nickname: null as string | null,
  avatarId: null as string | null,
  avatar: null,
  bio: null,
  onboardingCompleted: false,
  profileBasicsDone: false,
};

const completeBasics = {
  userId: "u1",
  nickname: "이음민트",
  avatarId: "mint",
  avatar: DEFAULT_PIXEL_AVATAR,
  bio: null,
  onboardingCompleted: false,
  profileBasicsDone: true,
};

assert.equal(
  resolvePostAuthPath(
    {
      ...completeBasics,
      onboardingCompleted: true,
    },
    "u1",
  ),
  "/",
);

// Soft-complete alone must NOT skip onboarding when basics missing.
mem.clear();
markOnboardingSoftComplete("u1");
assert.equal(hasProfileBasics(incomplete, "u1"), false);
assert.equal(resolvePostAuthPath(incomplete, "u1"), "/onboarding");

// Soft-complete + nickname+avatar → map (5.2 wizard finished; not 5.3 flag).
assert.equal(resolvePostAuthPath(completeBasics, "u1"), "/");

// Basics without soft-complete → still onboarding (interest stub).
mem.clear();
assert.equal(resolvePostAuthPath(completeBasics, "u1"), "/onboarding");

// Nickname validation
assert.equal(validateNickname("이음민트").ok, true);
assert.equal(validateNickname("Pixel_1").ok, true);
assert.equal(validateNickname("a").ok, false);
assert.equal(validateNickname("secret@gmail.com").ok, false);
assert.equal(validateNickname("bad name!").ok, false);

// Avatar JSON
assert.equal(isPixelAvatarConfig(DEFAULT_PIXEL_AVATAR), true);
assert.equal(isPixelAvatarConfig({ skin: "nope" }), false);
const rnd = randomPixelAvatar();
assert.equal(isPixelAvatarConfig(rnd), true);
assert.equal(normalizePixelAvatar(null).outfit, DEFAULT_PIXEL_AVATAR.outfit);
assert.equal(
  guestAvatarIdFromConfig({ ...DEFAULT_PIXEL_AVATAR, outfitColor: "coral" }),
  "coral",
);

console.log("smoke-auth-errors: ok");
