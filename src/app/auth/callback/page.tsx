"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import {
  completeOAuthCallback,
  navigateAfterOAuthSuccess,
} from "@/lib/auth/oauth-callback";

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
      const result = await completeOAuthCallback(window.location.href);
      if (!result.ok) {
        if (alive) setError(result.error);
        return;
      }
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
