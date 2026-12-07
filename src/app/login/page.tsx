"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { authLog } from "@/lib/auth/auth-log";
import { startGoogleOAuth } from "@/lib/auth/google";
import { resolvePostAuthPath } from "@/lib/auth/onboarding";
import { useAuth } from "@/lib/auth/use-auth";

export default function LoginPage() {
  const router = useRouter();
  const { ready, user, userId, profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clickLock = useRef(false);

  useEffect(() => {
    if (!ready || !user || !userId) return;
    const next = resolvePostAuthPath(profile, userId);
    authLog("ui", "login_existing_session_redirect", { nextPath: next });
    router.replace(next);
  }, [ready, user, userId, profile, router]);

  async function handleGoogle() {
    if (clickLock.current || busy) return;
    clickLock.current = true;
    setError(null);
    setBusy(true);
    authLog("oauth_start", "button_click");
    const { error: oauthError } = await startGoogleOAuth();
    if (oauthError) {
      authLog("oauth_start", "button_error");
      setError(oauthError);
      setBusy(false);
      clickLock.current = false;
      return;
    }
    // Navigating away — keep busy/disabled; no unlock.
  }

  return (
    <AuthShell
      title="로그인"
      eyebrow="PIXEL MEMBER"
      footer={
        <p>
          지도는 계정 없이 <Link href="/">게스트로 둘러보기</Link> 할 수 있어요.
        </p>
      }
    >
      <p className="auth-shell__copy">
        Google로 간편하게 가입·로그인해요. 게스트로 만든 방은 그대로 두고,
        로그인해도 소유권이 바뀌지 않아요. Google 이메일은 공개 프로필에 나오지
        않아요.
      </p>
      {error ? (
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="auth-google-btn"
        disabled={busy || !ready}
        aria-busy={busy}
        onClick={() => {
          void handleGoogle();
        }}
      >
        <span className="auth-google-btn__mark" aria-hidden>
          G
        </span>
        {busy ? "Google로 이동 중…" : !ready ? "준비 중…" : "Google로 계속하기"}
      </button>
      {busy ? (
        <div className="auth-loading" aria-hidden>
          <span className="auth-loading__dot" />
          <span className="auth-loading__dot" />
          <span className="auth-loading__dot" />
        </div>
      ) : null}
      <p className="auth-shell__hint">
        Preview가 Vercel 로그인을 먼저 물으면, Google 로그인 전에 Vercel SSO를
        완료하세요 (임시 진단 절차). 설정/리다이렉트가 안 되어 있으면 Google
        로그인이 실패할 수 있어요. 진단: /auth/debug
      </p>
    </AuthShell>
  );
}
