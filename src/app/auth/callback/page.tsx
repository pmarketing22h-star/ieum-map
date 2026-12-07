"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { authLog } from "@/lib/auth/auth-log";
import {
  completeOAuthCallback,
  navigateAfterOAuthSuccess,
  recordAuthCallbackFailure,
} from "@/lib/auth/oauth-callback";
import { writeAuthLastAttempt } from "@/lib/auth/last-attempt";

/**
 * Google OAuth redirect target.
 * Exchange once → hard navigate only after session ready.
 * Do not gate success navigation on effect `cancelled` / `router` identity.
 */
export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Google 로그인을 처리하고 있어요…");

  useEffect(() => {
    let alive = true;
    void (async () => {
      authLog("oauth_callback", "effect_start", {
        path: window.location.pathname,
        hasQuery: window.location.search.length > 1,
      });
      const result = await completeOAuthCallback(window.location.href);
      if (!result.ok) {
        authLog("oauth_callback", "effect_fail");
        recordAuthCallbackFailure(true);
        if (alive) setError(result.error);
        return;
      }
      writeAuthLastAttempt({
        t: Date.now(),
        ok: true,
        errorPresent: false,
        nextPath: result.nextPath,
        hasSession: Boolean(result.session),
        hasUser: Boolean(result.user?.id),
        profilePresent: Boolean(result.profile),
        onboardingCompleted: result.profile
          ? Boolean(result.profile.onboardingCompleted)
          : null,
        navigated: false,
        pathAtCapture: window.location.pathname,
        hasAuthCodeParam: new URL(window.location.href).searchParams.has(
          "code",
        ),
        hasOAuthErrorParam: false,
      });
      // Success path must not depend on `alive` — Strict Mode / router churn
      // previously cancelled the only redirect after a good exchange.
      if (alive) setStatus("로그인 완료! 이동 중…");
      navigateAfterOAuthSuccess(result.nextPath);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return (
      <AuthShell
        title="로그인 실패"
        footer={
          <p>
            <Link href="/login">다시 Google로 로그인</Link>
          </p>
        }
      >
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="확인 중">
      <p className="auth-shell__copy" aria-live="polite">
        {status}
      </p>
      <div className="auth-loading" aria-hidden>
        <span className="auth-loading__dot" />
        <span className="auth-loading__dot" />
        <span className="auth-loading__dot" />
      </div>
    </AuthShell>
  );
}
