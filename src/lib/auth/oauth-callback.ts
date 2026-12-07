/**
 * Idempotent Google OAuth callback completion (PKCE).
 *
 * Phase 5.1.2a — PKCE double-exchange (kept): detectSessionInUrl=false + one
 * exchange per code; recover via getSession on used-code/verifier races.
 *
 * Phase 5.1.2b — post-success stall: callback effect used `started` ref +
 * `cancelled` skip around `router.replace`, while `[router]` can change. That
 * cancelled the only success path after a good exchange (no error toast;
 * stuck on “확인 중”). 2nd /login visit found persisted session.
 */

import type { Session, User } from "@supabase/supabase-js";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { authLog } from "./auth-log";
import { mapAuthErrorMessage } from "./errors";
import { writeAuthLastAttempt } from "./last-attempt";
import { resolvePostAuthPath } from "./onboarding";
import {
  ensureMemberProfileStub,
  fetchMemberProfile,
  type MemberProfileStub,
} from "./profile";

export interface OAuthCallbackResult {
  ok: true;
  session: Session;
  user: User;
  profile: MemberProfileStub | null;
  nextPath: string;
}

export interface OAuthCallbackFailure {
  ok: false;
  error: string;
}

type Outcome = OAuthCallbackResult | OAuthCallbackFailure;

/** One exchange in flight per auth code (Strict Mode / remount safe). */
const inflightByCode = new Map<string, Promise<Outcome>>();

/** Ensure we only hard-navigate once after a successful callback. */
let postAuthNavigateStarted = false;

/** Exported for smoke tests — used when a second exchange races a successful one. */
export function isRecoverableExchangeError(error: unknown): boolean {
  const raw =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : error instanceof Error
        ? error.message
        : String(error ?? "");
  const blob = raw.toLowerCase();
  return (
    blob.includes("pkce") ||
    blob.includes("code verifier") ||
    blob.includes("code_verifier") ||
    blob.includes("already been used") ||
    blob.includes("invalid grant") ||
    blob.includes("auth code") ||
    blob.includes("flow state")
  );
}

function stripOAuthParamsFromUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (
    !url.searchParams.has("code") &&
    !url.searchParams.has("error") &&
    !url.searchParams.has("error_description") &&
    !url.searchParams.has("state")
  ) {
    return;
  }
  url.searchParams.delete("code");
  url.searchParams.delete("state");
  url.searchParams.delete("error");
  url.searchParams.delete("error_description");
  const clean = `${url.pathname}${url.search}${url.hash && !url.hash.includes("access_token") ? url.hash : ""}`;
  window.history.replaceState(window.history.state, "", clean || url.pathname);
}

async function loadProfileSoft(user: User): Promise<MemberProfileStub | null> {
  try {
    const stub = await ensureMemberProfileStub(user);
    authLog("oauth_callback", "profile_stub", {
      ok: stub.ok,
      reason: stub.reason ?? null,
      hasProfile: Boolean(stub.profile),
    });
    if (stub.profile) return stub.profile;
    return await fetchMemberProfile(user.id);
  } catch {
    authLog("oauth_callback", "profile_stub_threw_soft");
    return null;
  }
}

async function sessionFromClient(): Promise<Session | null> {
  const sb = getSupabaseAuthClient();
  const { data, error } = await sb.auth.getSession();
  if (error) {
    authLog("session", "getSession_error", {
      name: error.name,
      hasMessage: Boolean(error.message),
    });
    return null;
  }
  authLog("session", "getSession", {
    hasSession: Boolean(data.session),
    hasUser: Boolean(data.session?.user?.id),
  });
  return data.session;
}

async function finishWithSession(session: Session): Promise<Outcome> {
  const user = session.user;
  if (!user?.id) {
    return { ok: false, error: "사용자 정보를 읽지 못했어요." };
  }
  const profile = await loadProfileSoft(user);
  stripOAuthParamsFromUrl();
  const nextPath = resolvePostAuthPath(profile, user.id);
  authLog("oauth_callback", "session_ready", {
    nextPath,
    onboardingDone: Boolean(profile?.onboardingCompleted),
  });
  return {
    ok: true,
    session,
    user,
    profile,
    nextPath,
  };
}

async function exchangeOnce(code: string): Promise<Outcome> {
  const sb = getSupabaseAuthClient();
  authLog("oauth_callback", "exchange_start", { hasAuthCodeParam: true });
  const { data, error } = await sb.auth.exchangeCodeForSession(code);
  if (!error && data.session) {
    authLog("oauth_callback", "exchange_ok");
    return finishWithSession(data.session);
  }

  if (error) {
    authLog("oauth_callback", "exchange_error", {
      recoverable: isRecoverableExchangeError(error),
      name: error.name,
    });
  }

  if (error && isRecoverableExchangeError(error)) {
    const existing = await sessionFromClient();
    if (existing) return finishWithSession(existing);
  }

  if (error) {
    const existing = await sessionFromClient();
    if (existing) return finishWithSession(existing);
    return { ok: false, error: mapAuthErrorMessage(error) };
  }

  const existing = await sessionFromClient();
  if (existing) return finishWithSession(existing);
  return {
    ok: false,
    error: "세션을 만들지 못했어요. Google 로그인을 다시 시도해 주세요.",
  };
}

/**
 * Complete OAuth return. Safe to call from React Strict Mode double effects.
 */
export async function completeOAuthCallback(
  href = typeof window !== "undefined" ? window.location.href : "",
): Promise<Outcome> {
  if (!hasSupabaseAuthEnv()) {
    return { ok: false, error: "Supabase Auth 환경이 없어요." };
  }

  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { ok: false, error: "잘못된 콜백 URL이에요." };
  }

  const oauthError =
    url.searchParams.get("error_description") || url.searchParams.get("error");
  if (oauthError) {
    return {
      ok: false,
      error: mapAuthErrorMessage(new Error(decodeURIComponent(oauthError))),
    };
  }

  const code = url.searchParams.get("code");
  if (code) {
    const existing = inflightByCode.get(code);
    if (existing) {
      authLog("oauth_callback", "exchange_reuse_inflight");
      return existing;
    }
    const promise = exchangeOnce(code);
    inflightByCode.set(code, promise);
    return promise;
  }

  const session = await sessionFromClient();
  if (session) return finishWithSession(session);

  const hash = url.hash.replace(/^#/, "");
  if (hash) {
    const hashParams = new URLSearchParams(hash);
    const errDesc =
      hashParams.get("error_description") || hashParams.get("error");
    if (errDesc) {
      return {
        ok: false,
        error: mapAuthErrorMessage(new Error(decodeURIComponent(errDesc))),
      };
    }
  }

  return {
    ok: false,
    error: "세션을 만들지 못했어요. Google 로그인을 다시 시도해 주세요.",
  };
}

/**
 * Hard navigate after session is confirmed.
 * Uses location.replace (not client router) so a changing `router` identity /
 * cancelled effect cannot drop the only success navigation after Google return.
 */
export function navigateAfterOAuthSuccess(nextPath: string): boolean {
  if (typeof window === "undefined") return false;
  if (postAuthNavigateStarted) {
    authLog("navigate", "skip_duplicate", { nextPath });
    return false;
  }
  postAuthNavigateStarted = true;
  const target =
    nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
  authLog("navigate", "location_replace", { nextPath: target });
  try {
    const url = new URL(window.location.href);
    writeAuthLastAttempt({
      t: Date.now(),
      ok: true,
      errorPresent: false,
      nextPath: target,
      hasSession: true,
      hasUser: true,
      profilePresent: false,
      onboardingCompleted: null,
      navigated: true,
      pathAtCapture: url.pathname,
      hasAuthCodeParam: url.searchParams.has("code"),
      hasOAuthErrorParam:
        url.searchParams.has("error") ||
        url.searchParams.has("error_description"),
    });
  } catch {
    /* ignore */
  }
  window.location.replace(target);
  return true;
}

/** Record a failed callback outcome for /auth/debug (path D). */
export function recordAuthCallbackFailure(errorPresent: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    writeAuthLastAttempt({
      t: Date.now(),
      ok: false,
      errorPresent,
      nextPath: null,
      hasSession: false,
      hasUser: false,
      profilePresent: false,
      onboardingCompleted: null,
      navigated: false,
      pathAtCapture: url.pathname,
      hasAuthCodeParam: url.searchParams.has("code"),
      hasOAuthErrorParam:
        url.searchParams.has("error") ||
        url.searchParams.has("error_description"),
    });
  } catch {
    /* ignore */
  }
}

/** Test helper — clears in-flight map / navigate latch. */
export function __resetOAuthCallbackInflightForTests(): void {
  inflightByCode.clear();
  postAuthNavigateStarted = false;
}
