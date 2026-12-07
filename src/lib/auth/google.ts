/**
 * Google OAuth via Supabase Auth.
 * Client Secret must live only in Supabase Dashboard — never in client or repo.
 */

import {
  authCallbackUrl,
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { mapAuthErrorMessage } from "./errors";

export async function startGoogleOAuth(): Promise<{ error: string | null }> {
  if (!hasSupabaseAuthEnv()) {
    return {
      error:
        "Auth용 Supabase 환경 변수가 없어요. Preview에 URL/anon 키를 확인해 주세요.",
    };
  }
  try {
    const sb = getSupabaseAuthClient();
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: authCallbackUrl(),
        queryParams: {
          // Ask Google for a refresh-capable consent when available.
          access_type: "offline",
          prompt: "select_account",
        },
      },
    });
    if (error) return { error: mapAuthErrorMessage(error) };
    return { error: null };
  } catch (err) {
    return { error: mapAuthErrorMessage(err) };
  }
}
