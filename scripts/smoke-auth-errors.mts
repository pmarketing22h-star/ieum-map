/**
 * Phase 5.1.2 / 5.2 — Auth/OAuth errors, public label, onboarding path, nickname, avatar.
 */
import assert from "node:assert/strict";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import { validateNickname } from "../src/lib/auth/nickname.ts";
import { resolvePostAuthPath } from "../src/lib/auth/onboarding.ts";
import { isRecoverableExchangeError } from "../src/lib/auth/oauth-callback.ts";
import { publicMemberLabel } from "../src/lib/auth/profile.ts";
import { guestAvatarIdFromConfig } from "../src/lib/avatar/palette.ts";
import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
  randomPixelAvatar,
} from "../src/lib/avatar/random.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";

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

assert.equal(
  resolvePostAuthPath(
    {
      userId: "u1",
      nickname: "a",
      avatarId: "mint",
      avatar: DEFAULT_PIXEL_AVATAR,
      bio: null,
      onboardingCompleted: true,
      profileBasicsDone: true,
    },
    "u1",
  ),
  "/",
);
assert.equal(
  resolvePostAuthPath(
    {
      userId: "u1",
      nickname: "a",
      avatarId: "mint",
      avatar: DEFAULT_PIXEL_AVATAR,
      bio: null,
      onboardingCompleted: false,
      profileBasicsDone: true,
    },
    "u1",
  ),
  "/onboarding",
);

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
assert.equal(guestAvatarIdFromConfig({ ...DEFAULT_PIXEL_AVATAR, outfitColor: "coral" }), "coral");

console.log("smoke-auth-errors: ok");
