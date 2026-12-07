/**
 * Google OAuth via Supabase Auth.
 * Client Secret must live only in Supabase Dashboard — never in client or repo.
 */

import {
  authCallbackUrl,
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { authLog } from "./auth-log";
import { mapAuthErrorMessage } from "./errors";

let oauthStartInflight: Promise<{ error: string | null }> | null = null;

/**
 * Start Google OAuth once (debounced). Writes PKCE verifier, then navigates.
 * Uses skipBrowserRedirect so navigation happens only after the client returns a URL.
 */
export async function startGoogleOAuth(): Promise<{ error: string | null }> {
  if (oauthStartInflight) return oauthStartInflight;

  oauthStartInflight = (async () => {
    if (!hasSupabaseAuthEnv()) {
      return {
        error:
          "Auth용 Supabase 환경 변수가 없어요. Preview에 URL/anon 키를 확인해 주세요.",
      };
    }
    try {
      const sb = getSupabaseAuthClient();
      const redirectTo = authCallbackUrl();
      const { data, error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });
      if (error) {
        authLog("oauth_start", "signIn_error", { name: error.name });
        return { error: mapAuthErrorMessage(error) };
      }
      if (!data.url) {
        authLog("oauth_start", "missing_url");
        return {
          error: "Google 로그인 URL을 만들지 못했어요. provider 설정을 확인해 주세요.",
        };
      }
      authLog("oauth_start", "assign_provider", {
        redirectTo,
        hasUrl: true,
      });
      // Full navigation — keeps PKCE verifier in localStorage for the return hop.
      window.location.assign(data.url);
      return { error: null };
    } catch (err) {
      return { error: mapAuthErrorMessage(err) };
    } finally {
      // Release after a tick so a double-click in the same event loop shares this promise;
      // if redirect did not happen (error), button can be used again.
      queueMicrotask(() => {
        oauthStartInflight = null;
      });
    }
  })();

  return oauthStartInflight;
}

export function __resetGoogleOAuthStartForTests(): void {
  oauthStartInflight = null;
}
