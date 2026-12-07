/**
 * Idempotent Google OAuth callback completion (PKCE).
 *
 * Root cause (Phase 5.1.1): with detectSessionInUrl=true, GoTrueClient._initialize()
 * already exchanges the auth code and removes the PKCE verifier. The callback page
 * then called exchangeCodeForSession again → AuthPKCECodeVerifierMissingError /
 * used-code failure even though the session was saved. User saw "fail" on 1st try;
 * 2nd visit to /login found the persisted session and looked like success.
 *
 * Fix: detectSessionInUrl=false + single in-flight exchange per code; on exchange
 * failure, recover via getSession() if a session was already persisted.
 */

import type { Session, User } from "@supabase/supabase-js";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { mapAuthErrorMessage } from "./errors";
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
  // Keep path; drop hash tokens if any.
  const clean = `${url.pathname}${url.search}${url.hash && !url.hash.includes("access_token") ? url.hash : ""}`;
  window.history.replaceState(window.history.state, "", clean || url.pathname);
}

async function loadProfileSoft(user: User): Promise<MemberProfileStub | null> {
  // Missing profiles table must never fail OAuth.
  try {
    const stub = await ensureMemberProfileStub(user);
    if (stub.profile) return stub.profile;
    return await fetchMemberProfile(user.id);
  } catch {
    return null;
  }
}

async function sessionFromClient(): Promise<Session | null> {
  const sb = getSupabaseAuthClient();
  const { data, error } = await sb.auth.getSession();
  if (error) return null;
  return data.session;
}

async function finishWithSession(session: Session): Promise<Outcome> {
  const user = session.user;
  if (!user?.id) {
    return { ok: false, error: "사용자 정보를 읽지 못했어요." };
  }
  const profile = await loadProfileSoft(user);
  stripOAuthParamsFromUrl();
  return {
    ok: true,
    session,
    user,
    profile,
    nextPath: resolvePostAuthPath(profile, user.id),
  };
}

async function exchangeOnce(code: string): Promise<Outcome> {
  const sb = getSupabaseAuthClient();
  const { data, error } = await sb.auth.exchangeCodeForSession(code);
  if (!error && data.session) {
    return finishWithSession(data.session);
  }

  // Idempotent recovery: init/other mount may have already persisted session.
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
 * Redirect only after this returns ok:true (session persisted).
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
    if (existing) return existing;
    // Keep the promise for this code for the page lifetime so Strict Mode
    // remounts / double effects share one exchange (never re-consume PKCE).
    const promise = exchangeOnce(code);
    inflightByCode.set(code, promise);
    return promise;
  }

  // No code — maybe already signed in (refresh on /auth/callback).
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

/** Test helper — clears in-flight map. */
export function __resetOAuthCallbackInflightForTests(): void {
  inflightByCode.clear();
}
