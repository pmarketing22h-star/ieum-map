import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "./client";

/** Distinct from guest anon storage — member Auth session only. */
export const IEUM_AUTH_STORAGE_KEY = "ieum-map-auth-v1";

let cached: SupabaseClient | null = null;

export function hasSupabaseAuthEnv(): boolean {
  return hasSupabaseEnv();
}

/**
 * Member Auth client (email/password). Separate from guest anon client.
 * Identity = auth.uid() / session.user — never nickname/localStorage.
 */
export function getSupabaseAuthClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) {
    throw new Error(
      "Supabase env missing (NEXT_PUBLIC_SUPABASE_URL + PUBLISHABLE/ANON key)",
    );
  }
  if (cached) return cached;
  cached = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
      storageKey: IEUM_AUTH_STORAGE_KEY,
    },
  });
  return cached;
}

/** Site origin for Auth redirectTo (browser). */
export function getAuthRedirectOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "";
}

export function authCallbackUrl(origin = getAuthRedirectOrigin()): string {
  return `${origin}/auth/callback`;
}

export function authResetUrl(origin = getAuthRedirectOrigin()): string {
  return `${origin}/auth/reset`;
}
