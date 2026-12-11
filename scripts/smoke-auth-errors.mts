/**
 * Phase 5.2–5.4 — Auth routing, nickname ownership, interest + bio validation.
 */
import assert from "node:assert/strict";
import { BIO_MAX, validateBio } from "../src/lib/auth/bio.ts";
import { mapAuthErrorMessage } from "../src/lib/auth/errors.ts";
import {
  roomIdentityFromGuest,
  roomIdentityFromMember,
} from "../src/lib/auth/room-identity.ts";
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
  shouldRetainProfileDuringSoftSync,
} from "../src/lib/auth/onboarding.ts";
import { isRecoverableExchangeError } from "../src/lib/auth/oauth-callback.ts";
import {
  displayNameFromUser,
  escapeIlikeExact,
  nicknameOwnedByOther,
  publicMemberLabel,
} from "../src/lib/auth/profile.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";
import {
  IEUM_PWA_OAUTH_FLAG_KEY,
  callbackUrlHasPwaMarker,
  clearOAuthStartedFromStandalone,
  hasOAuthStartedFromStandaloneFlag,
  markOAuthStartedFromStandalone,
  shouldShowPwaOAuthReturnGuidance,
} from "../src/lib/pwa/oauth-bridge.ts";
import {
  clearHostToken,
  getHostToken,
  hasHostToken,
  hostTokenStorageKey,
  legacyHostTokenStorageKey,
  saveHostToken,
  setHostTokenOwner,
} from "../src/lib/rooms/host-token.ts";
import { authCallbackUrl } from "../src/lib/supabase/auth-client.ts";

const mem = new Map<string, string>();
const sessionMem = new Map<string, string>();
const memoryStorage = (store: Map<string, string>): Storage =>
  ({
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size;
    },
  }) as Storage;
(
  globalThis as unknown as {
    localStorage: Storage;
    sessionStorage: Storage;
    window: { localStorage: Storage; sessionStorage: Storage };
  }
).localStorage = memoryStorage(mem);
(
  globalThis as unknown as { sessionStorage: Storage }
).sessionStorage = memoryStorage(sessionMem);
(globalThis as unknown as {
  window: { localStorage: Storage; sessionStorage: Storage };
}).window = {
  localStorage: (globalThis as unknown as { localStorage: Storage })
    .localStorage,
  sessionStorage: (globalThis as unknown as { sessionStorage: Storage })
    .sessionStorage,
};

assert.match(
  mapAuthErrorMessage({ message: "Unsupported provider: provider is not enabled" }),
  /Google/,
);
assert.equal(
  isRecoverableExchangeError({ message: "Invalid grant: code already used" }),
  true,
);

// Phase 5.5.1 — never surface Google full_name / email as public nick.
const label = publicMemberLabel(null, "abcd-efgh-ijkl", {
  id: "abcd-efgh-ijkl",
  app_metadata: {},
  user_metadata: { email: "secret@gmail.com", full_name: "Pixel Mina" },
  aud: "authenticated",
  created_at: "",
} as never);
assert.equal(label, "회원 abcdef");
assert.notEqual(label, "Pixel Mina");
assert.ok(!label.includes("@"));
assert.ok(!label.includes("Pixel"));

const nickLabel = publicMemberLabel(
  {
    userId: "abcd-efgh-ijkl",
    nickname: "이음민트",
    avatarId: "mint",
    avatar: DEFAULT_PIXEL_AVATAR,
    bio: null,
    onboardingCompleted: true,
    profileBasicsDone: true,
    persistedToDb: true,
  },
  "abcd-efgh-ijkl",
  {
    id: "abcd-efgh-ijkl",
    app_metadata: {},
    user_metadata: { full_name: "Pixel Mina" },
    aud: "authenticated",
    created_at: "",
  } as never,
);
assert.equal(nickLabel, "이음민트");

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

// Phase 8.6.4 — soft sync same uid keeps painted profile; switch/logout clears.
assert.equal(shouldRetainProfileDuringSoftSync("u1", "u1"), true);
assert.equal(shouldRetainProfileDuringSoftSync("u1", "u2"), false);
assert.equal(shouldRetainProfileDuringSoftSync(null, "u1"), false);
assert.equal(shouldRetainProfileDuringSoftSync("u1", null), false);

// Phase 5.3: interest_incomplete must go to onboarding (not map).
mem.clear();
assert.equal(resolvePostAuthPath(null, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/onboarding");
markOnboardingSoftComplete("u1");
assert.equal(resolvePostAuthPath(dbReady, "u1"), "/onboarding");
assert.equal(resolvePostAuthPath(complete, "u1"), "/home");
assert.equal(resolvePostAuthPath(localOnly, "u1"), "/onboarding");

{
  const { safeAppPath, legacyRootMapRedirect, mapDeepLink } = await import(
    "../src/lib/auth/app-paths.ts"
  );
  assert.equal(safeAppPath("/map"), "/map");
  assert.equal(safeAppPath("/onboarding"), "/onboarding");
  assert.equal(safeAppPath("//evil.example"), "/map");
  assert.equal(safeAppPath("https://evil.example"), "/map");
  assert.equal(safeAppPath("/map?event=tourapi:1"), "/map?event=tourapi%3A1");
  assert.equal(safeAppPath("/unknown"), "/map");
  assert.equal(
    legacyRootMapRedirect(new URLSearchParams("event=seoul:1")),
    "/map?event=seoul%3A1",
  );
  assert.equal(legacyRootMapRedirect({}), null);
  assert.equal(mapDeepLink("place", "lm-namsan-tower"), "/map?place=lm-namsan-tower");
}

assert.equal(nicknameOwnedByOther(null, "u1"), false);
assert.equal(nicknameOwnedByOther("u1", "u1"), false);
assert.equal(nicknameOwnedByOther("u2", "u1"), true);
assert.equal(escapeIlikeExact("a_b%c\\d"), "a\\_b\\%c\\\\d");

assert.equal(validateNickname("이음민트").ok, true);
assert.equal(validateNickname("a").ok, false);

// Phase 5.5.3 C — create allowlist + guest nick; bad Bearer ≠ guest (unit).
{
  const { parseCreateRoomBody } = await import("../src/lib/rooms/validate.ts");
  const { resolveRequestAuth } = await import(
    "../src/lib/auth/verify-request-user.ts"
  );

  const forged = parseCreateRoomBody({
    name: "테스트방",
    topic: "한줄주제",
    category: "자유 주제",
    intro: "소개입니다요",
    lat: 37.56,
    lng: 126.98,
    createdByUserId: "attacker-uuid",
    host_token_hash: "deadbeef",
    occupantCount: 999,
    createdByNickname: "게스트닉",
  });
  assert.ok(!("error" in forged));
  if (!("error" in forged)) {
    assert.equal(forged.createdByUserId, undefined);
    assert.equal(forged.createdByNickname, "게스트닉");
    assert.ok(!("host_token_hash" in forged));
    assert.ok(!("occupantCount" in forged));
  }

  const badNick = parseCreateRoomBody({
    name: "테스트방",
    topic: "한줄주제",
    category: "자유 주제",
    intro: "소개입니다요",
    lat: 37.56,
    lng: 126.98,
    createdByNickname: "a",
  });
  assert.ok("error" in badNick);

  const guestReq = new Request("http://localhost/api/rooms", { method: "POST" });
  const guestAuth = await resolveRequestAuth(guestReq);
  assert.equal(guestAuth.status, "guest");

  const badJwtReq = new Request("http://localhost/api/rooms", {
    method: "POST",
    headers: { Authorization: "Bearer not-a-real-jwt" },
  });
  // Without live Supabase, verify fails → invalid (never guest).
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJub25lIn0.e30.";
  const badAuth = await resolveRequestAuth(badJwtReq);
  assert.equal(badAuth.status, "invalid");
}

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

// Opaque fallback — never Google metadata.
assert.equal(
  displayNameFromUser({
    id: "abcd-efgh-ijkl",
    app_metadata: {},
    user_metadata: { full_name: "Pixel Mina", name: "Mina" },
    aud: "authenticated",
    created_at: "",
  } as never),
  "회원 abcdef",
);

// Guest path strips leftover member userId / avatar_json.
const spoofedGuest = roomIdentityFromGuest({
  nickname: "게스트닉",
  avatarId: "mint",
  sessionId: "sess-guest",
  userId: "victim-uuid",
  avatar: DEFAULT_PIXEL_AVATAR,
});
assert.equal(spoofedGuest.kind, "guest");
assert.equal(spoofedGuest.userId, null);
assert.equal(spoofedGuest.avatar, null);

// hostToken per-member scoping — logout must not transfer manage to guest.
mem.clear();
setHostTokenOwner({ kind: "member", userId: "uid-a" });
saveHostToken("room-1", "token-a");
assert.equal(getHostToken("room-1"), "token-a");
assert.ok(hasHostToken("room-1"));
assert.equal(
  mem.get(hostTokenStorageKey("room-1", { kind: "member", userId: "uid-a" })),
  "token-a",
);
setHostTokenOwner({ kind: "guest" });
assert.equal(getHostToken("room-1"), null);
assert.ok(!hasHostToken("room-1"));
setHostTokenOwner({ kind: "member", userId: "uid-a" });
assert.equal(getHostToken("room-1"), "token-a");
setHostTokenOwner({ kind: "member", userId: "uid-b" });
assert.equal(getHostToken("room-1"), null);
setHostTokenOwner({ kind: "guest" });
saveHostToken("room-g", "token-g");
assert.equal(getHostToken("room-g"), "token-g");
setHostTokenOwner({ kind: "member", userId: "uid-a" });
assert.equal(getHostToken("room-g"), null);
// Legacy unscoped: member may claim; guest must not.
mem.set(legacyHostTokenStorageKey("room-legacy"), "token-legacy");
setHostTokenOwner({ kind: "guest" });
assert.equal(getHostToken("room-legacy"), null);
setHostTokenOwner({ kind: "member", userId: "uid-a" });
assert.equal(getHostToken("room-legacy"), "token-legacy");
assert.equal(mem.get(legacyHostTokenStorageKey("room-legacy")), undefined);
clearHostToken("room-legacy");
assert.equal(getHostToken("room-legacy"), null);

// Phase 8.6.2 — create while active owner is still guest must not mis-scope
// a member token (refresh would hide 「방 삭제」).
mem.clear();
sessionMem.clear();
setHostTokenOwner({ kind: "guest" });
saveHostToken("room-hydrate", "token-hydrate", {
  kind: "member",
  userId: "uid-hydrate",
});
assert.equal(
  mem.get(
    hostTokenStorageKey("room-hydrate", {
      kind: "member",
      userId: "uid-hydrate",
    }),
  ),
  "token-hydrate",
);
assert.ok(!mem.get(hostTokenStorageKey("room-hydrate", { kind: "guest" })));
assert.equal(getHostToken("room-hydrate"), "token-hydrate");
setHostTokenOwner({ kind: "guest" });
assert.equal(getHostToken("room-hydrate"), null);
setHostTokenOwner({ kind: "member", userId: "uid-hydrate" });
assert.equal(getHostToken("room-hydrate"), "token-hydrate");

// Phase 10.0.1 — same-origin PWA OAuth redirectTo + return guidance markers.
assert.equal(
  authCallbackUrl("https://ieum-map-git-preview.vercel.app"),
  "https://ieum-map-git-preview.vercel.app/auth/callback",
);
assert.equal(
  authCallbackUrl("https://ieum-map-git-preview.vercel.app", { fromPwa: true }),
  "https://ieum-map-git-preview.vercel.app/auth/callback?pwa=1",
);
assert.ok(
  !authCallbackUrl("https://example.vercel.app", { fromPwa: true }).includes(
    "_vercel",
  ),
);
assert.equal(
  callbackUrlHasPwaMarker(
    "https://example.vercel.app/auth/callback?pwa=1&code=abc",
  ),
  true,
);
assert.equal(
  callbackUrlHasPwaMarker("https://example.vercel.app/auth/callback?code=abc"),
  false,
);

mem.clear();
sessionMem.clear();
clearOAuthStartedFromStandalone();
assert.equal(hasOAuthStartedFromStandaloneFlag(), false);
markOAuthStartedFromStandalone();
assert.equal(sessionMem.get(IEUM_PWA_OAUTH_FLAG_KEY), "1");
assert.equal(hasOAuthStartedFromStandaloneFlag(), true);

Object.defineProperty(globalThis, "window", {
  configurable: true,
  writable: true,
  value: {
    localStorage: (globalThis as unknown as { localStorage: Storage })
      .localStorage,
    sessionStorage: (globalThis as unknown as { sessionStorage: Storage })
      .sessionStorage,
    matchMedia: () => ({ matches: false }),
    navigator: { standalone: false },
  },
});
assert.equal(
  shouldShowPwaOAuthReturnGuidance(
    "https://example.vercel.app/auth/callback?pwa=1&code=x",
  ),
  true,
);
clearOAuthStartedFromStandalone();
assert.equal(hasOAuthStartedFromStandaloneFlag(), false);

console.log("smoke-auth-errors: ok");
