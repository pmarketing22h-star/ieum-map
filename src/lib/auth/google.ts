/**
 * Google OAuth via Supabase Auth.
 * Client Secret must live only in Supabase Dashboard — never in client or repo.
 *
 * Phase 10.0.1 — from an installed PWA, stay on same-window navigation
 * (`location.assign`, never `window.open` / `target=_blank`) and keep
 * `redirectTo` on the installed origin so Preview share hosts stay correct.
 */

import {
  authCallbackUrl,
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";
import { isStandaloneDisplay } from "@/lib/pwa/install";
import { markOAuthStartedFromStandalone } from "@/lib/pwa/oauth-bridge";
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
      const fromPwa = isStandaloneDisplay();
      if (fromPwa) {
        markOAuthStartedFromStandalone();
      }
      // Same-origin callback only — Preview origin comes from window.location.
      const redirectTo = authCallbackUrl(undefined, { fromPwa });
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
      if (error) return { error: mapAuthErrorMessage(error) };
      if (!data.url) {
        return {
          error:
            "Google 로그인 URL을 만들지 못했어요. provider 설정을 확인해 주세요.",
        };
      }
      // Same-window full navigation — never window.open / _blank (breaks PWA).
      // Keeps PKCE verifier in this browsing context for the return hop.
      window.location.assign(data.url);
      return { error: null };
    } catch (err) {
      return { error: mapAuthErrorMessage(err) };
    } finally {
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
