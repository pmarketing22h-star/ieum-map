import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "./client";

/** Distinct from guest anon storage — member Auth session only. */
export const IEUM_AUTH_STORAGE_KEY = "ieum-map-auth-v1";

let cached: SupabaseClient | null = null;

export function hasSupabaseAuthEnv(): boolean {
  return hasSupabaseEnv();
}

/**
 * Member Auth client (Google OAuth via Supabase). Separate from guest anon.
 * Identity = auth.uid() / session.user — never nickname/localStorage/email.
 * Google Client Secret stays in Supabase Dashboard only — never in this client.
 *
 * detectSessionInUrl MUST stay false: PKCE exchange is owned by
 * `completeOAuthCallback` so init cannot consume the verifier before the
 * callback runs (Phase 5.1.2 first-login race).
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
      detectSessionInUrl: false,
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

/** Google Cloud Console → Authorized redirect URIs (Supabase callback). */
export function supabaseGoogleCallbackUrl(supabaseProjectUrl: string): string {
  const base = supabaseProjectUrl.replace(/\/$/, "");
  return `${base}/auth/v1/callback`;
}
