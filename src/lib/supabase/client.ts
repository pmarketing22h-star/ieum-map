import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Prefer publishable key from .env.local; keep anon key as fallback. */
export function getSupabasePublicKey(): string | undefined {
  const publishable =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  return publishable || anon || undefined;
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && getSupabasePublicKey(),
  );
}

let cached: SupabaseClient | null = null;

/**
 * Guest / public Supabase client — rooms Realtime, Presence, Storage drafts.
 * Phase 5.1: keep persistSession/autoRefresh OFF so guest Presence is not
 * tied to member Auth. Use `getSupabaseAuthClient()` for logged-in members.
 * Never put service-role keys here.
 */
export function getSupabaseAnonClient(): SupabaseClient {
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
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "ieum-map-guest-anon",
    },
  });
  return cached;
}
