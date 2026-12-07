"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { startGoogleOAuth } from "@/lib/auth/google";
import { resolvePostAuthPath } from "@/lib/auth/onboarding";
import { useAuth } from "@/lib/auth/use-auth";

export default function LoginPage() {
  const router = useRouter();
  const { ready, user, userId, profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || !user || !userId) return;
    router.replace(resolvePostAuthPath(profile, userId));
  }, [ready, user, userId, profile, router]);

  async function handleGoogle() {
    setError(null);
    setBusy(true);
    const { error: oauthError } = await startGoogleOAuth();
    if (oauthError) {
      setError(oauthError);
      setBusy(false);
    }
    // On success browser redirects to Google → callback.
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
        disabled={busy}
        onClick={() => {
          void handleGoogle();
        }}
      >
        <span className="auth-google-btn__mark" aria-hidden>
          G
        </span>
        {busy ? "Google로 이동 중…" : "Google로 계속하기"}
      </button>
      <p className="auth-shell__hint">
        Preview에서 Google provider·리다이렉트 URL을 설정하기 전에는 로그인이
        실패할 수 있어요.
      </p>
    </AuthShell>
  );
}
