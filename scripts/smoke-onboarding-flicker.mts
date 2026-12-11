/**
 * Phase 8.6.4 — simulate the pre-fix refresh/profileReady remount loop vs fix.
 * No network / no paid services.
 */
import assert from "node:assert/strict";
import {
  classifyMemberOnboarding,
  resolveOnboardingStep,
  resolvePostAuthPath,
  shouldRetainProfileDuringSoftSync,
} from "../src/lib/auth/onboarding.ts";
import { DEFAULT_PIXEL_AVATAR } from "../src/lib/avatar/types.ts";

type GateEvent =
  | { type: "set_step"; step: string }
  | { type: "refresh" }
  | { type: "show_loading" }
  | { type: "show_wizard"; step: string };

interface SimProfile {
  nickname: string | null;
  avatar: typeof DEFAULT_PIXEL_AVATAR | null;
  onboardingCompleted: boolean;
  persistedToDb: boolean;
  profileBasicsDone: boolean;
}

function interestIncomplete(): SimProfile {
  return {
    nickname: "새멤버민트",
    avatar: DEFAULT_PIXEL_AVATAR,
    onboardingCompleted: false,
    persistedToDb: true,
    profileBasicsDone: true,
  };
}

function completeProfile(): SimProfile {
  return { ...interestIncomplete(), onboardingCompleted: true };
}

/**
 * Old gate: after remote hit, always refresh() → profileReady false → loading
 * → ready → effect again → infinite blink for interest_incomplete.
 */
function simulateLegacyGate(cycles: number): GateEvent[] {
  const events: GateEvent[] = [];
  let profileReady = true;
  let wizardOpen = false;
  let step = "nickname";
  const remote = interestIncomplete();

  for (let i = 0; i < cycles; i++) {
    // Each cycle: profileReady true after prior refresh → gate runs → refresh again.
    assert.equal(profileReady, true);
    step = resolveOnboardingStep(
      {
        userId: "u-new",
        ...remote,
        avatarId: "mint",
        bio: null,
      },
      "u-new",
    );
    events.push({ type: "set_step", step });
    wizardOpen = true;
    events.push({ type: "refresh" });
    profileReady = false; // soft refresh clears ready (legacy AuthProvider)
    events.push({ type: "show_loading" });
    profileReady = true; // refresh finished → effect deps fire again next cycle
  }
  assert.ok(wizardOpen);
  return events;
}

/**
 * Fixed gate: one-shot step resolve; no refresh from gate; soft sync retains
 * profileReady so wizard stays mounted.
 */
function simulateFixedGate(cycles: number): GateEvent[] {
  const events: GateEvent[] = [];
  let profileReady = true;
  let wizardOpen = false;
  let gatedUserId: string | null = null;
  let step = "nickname";
  const userId = "u-new";
  const remote = interestIncomplete();

  for (let i = 0; i < cycles; i++) {
    // Soft refresh mid-wizard (avatar onDone / TOKEN_REFRESHED)
    const retain = shouldRetainProfileDuringSoftSync(userId, userId);
    if (!retain) {
      profileReady = false;
      events.push({ type: "show_loading" });
      profileReady = true;
    }

    if (!profileReady) {
      events.push({ type: "show_loading" });
      continue;
    }

    if (wizardOpen && gatedUserId === userId) {
      // completion watch only — no refresh, no set_step
      events.push({ type: "show_wizard", step });
      continue;
    }

    step = resolveOnboardingStep(
      {
        userId,
        ...remote,
        avatarId: "mint",
        bio: null,
      },
      userId,
    );
    events.push({ type: "set_step", step });
    gatedUserId = userId;
    wizardOpen = true;
    events.push({ type: "show_wizard", step });
  }
  return events;
}

const legacy = simulateLegacyGate(5);
const legacyRefresh = legacy.filter((e) => e.type === "refresh").length;
const legacyLoading = legacy.filter((e) => e.type === "show_loading").length;
assert.ok(legacyRefresh >= 5, "legacy must refresh every gate cycle");
assert.ok(legacyLoading >= 5, "legacy must flash loading every cycle");

const fixed = simulateFixedGate(5);
const fixedRefresh = fixed.filter((e) => e.type === "refresh").length;
const fixedLoading = fixed.filter((e) => e.type === "show_loading").length;
const fixedSetStep = fixed.filter((e) => e.type === "set_step").length;
const fixedWizard = fixed.filter((e) => e.type === "show_wizard").length;
assert.equal(fixedRefresh, 0, "fixed gate must never call refresh");
assert.equal(fixedLoading, 0, "same-uid soft sync must not flash loading");
assert.equal(fixedSetStep, 1, "step resolved once");
assert.equal(fixedWizard, 5, "wizard stays up across cycles");
assert.equal(
  fixed.filter((e) => e.type === "show_wizard" && e.step === "interests")
    .length,
  5,
);

// Returning / complete members still route HOME; incomplete stay onboarding.
const incomplete = {
  userId: "u1",
  ...interestIncomplete(),
  avatarId: "mint",
  bio: null,
};
const done = {
  userId: "u1",
  ...completeProfile(),
  avatarId: "mint",
  bio: null,
};
assert.equal(classifyMemberOnboarding(incomplete), "interest_incomplete");
assert.equal(resolvePostAuthPath(incomplete, "u1"), "/onboarding");
assert.equal(resolveOnboardingStep(incomplete, "u1"), "interests");
assert.equal(classifyMemberOnboarding(done), "complete");
assert.equal(resolvePostAuthPath(done, "u1"), "/home");

// Account switch still clears retain.
assert.equal(shouldRetainProfileDuringSoftSync("u1", "u2"), false);

console.log("smoke-onboarding-flicker: ok");
