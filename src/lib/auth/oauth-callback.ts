/**
 * Idempotent Google OAuth callback completion (PKCE).
 *
 * Phase 5.1.2a — PKCE double-exchange: detectSessionInUrl=false + one exchange
 * per code; recover via getSession on used-code/verifier races.
 *
 * Phase 5.1.2b — post-success navigate via window.location.replace so a
 * changing router identity / cancelled effect cannot drop success navigation.
 */

import type { Session, User } from "@supabase/supabase-js";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { APP_PATHS, safeAppPath } from "./app-paths";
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
    if (stub.profile?.persistedToDb) return stub.profile;
    let profile = stub.profile ?? (await fetchMemberProfile(user.id));
    // Retry once so returning members are not branched as new before profiles load.
    if (!profile?.persistedToDb) {
      await new Promise((r) => setTimeout(r, 200));
      profile = await fetchMemberProfile(user.id);
    }
    return profile;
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
    if (existing) return existing;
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
  if (postAuthNavigateStarted) return false;
  postAuthNavigateStarted = true;
  // Allowlist only — never open-redirect off-site or to unknown paths.
  // Default post-auth landing is HOME; map deep-links still pass via allowlist.
  const target = safeAppPath(nextPath, APP_PATHS.home);
  window.location.replace(target);
  return true;
}

/** Test helper — clears in-flight map / navigate latch. */
export function __resetOAuthCallbackInflightForTests(): void {
  inflightByCode.clear();
  postAuthNavigateStarted = false;
}
