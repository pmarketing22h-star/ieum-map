"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { completeOAuthCallback } from "@/lib/auth/oauth-callback";

/**
 * Google OAuth redirect target.
 * Exchanges PKCE code once (idempotent), then redirects only after session is ready.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Google 로그인을 처리하고 있어요…");
  const started = useRef(false);

  useEffect(() => {
    // Guard against overlapping starts; completeOAuthCallback also dedupes by code.
    if (started.current) return;
    started.current = true;

    let cancelled = false;
    void (async () => {
      const result = await completeOAuthCallback(window.location.href);
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setStatus("로그인 완료! 이동 중…");
      router.replace(result.nextPath);
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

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
