import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicKey, hasSupabaseEnv } from "@/lib/supabase/client";

/**
 * Server-only Supabase client stamped with the caller's JWT.
 * Used for club RPCs + RLS SELECTs — never service_role for club mutations.
 */
export function createClubUserClient(accessToken: string): SupabaseClient {
  if (!hasSupabaseEnv()) {
    throw new Error("club_schema_missing");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) {
    throw new Error("club_schema_missing");
  }
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
}

/** Anon / public reads (active club cards). */
export function createClubAnonClient(): SupabaseClient {
  if (!hasSupabaseEnv()) {
    throw new Error("club_schema_missing");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = getSupabasePublicKey();
  if (!url || !key) {
    throw new Error("club_schema_missing");
  }
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
