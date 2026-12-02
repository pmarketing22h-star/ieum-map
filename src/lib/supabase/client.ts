import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  );
}

let cached: SupabaseClient | null = null;

/** Browser + server anon client. Never put service-role keys here. */
export function getSupabaseAnonClient(): SupabaseClient {
  if (!hasSupabaseEnv()) {
    throw new Error("Supabase env missing (URL + anon key)");
  }
  if (cached) return cached;
  cached = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
  return cached;
}
