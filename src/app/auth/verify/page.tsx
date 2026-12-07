"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import {
  authCallbackUrl,
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

function VerifyBody() {
  const params = useSearchParams();
  const email = params.get("email")?.trim() || "";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    setError(null);
    setMessage(null);
    if (!email) {
      setError("이메일이 없어요. 회원가입을 다시 진행해 주세요.");
      return;
    }
    if (!hasSupabaseAuthEnv()) {
      setError("Supabase Auth 환경이 준비되지 않았어요.");
      return;
    }
    setBusy(true);
    try {
      const sb = getSupabaseAuthClient();
      const { error: resendError } = await sb.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: authCallbackUrl() },
      });
      if (resendError) {
        setError(mapAuthErrorMessage(resendError));
      } else {
        setMessage("확인 메일을 다시 보냈어요. 받은편지함을 확인해 주세요.");
      }
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="이메일 확인"
      eyebrow="ALMOST THERE"
      footer={
        <p>
          <Link href="/login">로그인으로</Link>
        </p>
      }
    >
      <p className="auth-shell__copy">
        {email ? (
          <>
            <strong>{email}</strong> 으로 확인 메일을 보냈어요.
          </>
        ) : (
          <>가입하신 이메일로 확인 링크를 보냈어요.</>
        )}{" "}
        링크를 누르면 가입이 완료돼요. Preview 기본 SMTP는 팀 멤버 메일·시간당
        한도가 작을 수 있어요 — 메일이 안 오면 SMTP 설정을 확인해 주세요.
      </p>
      {message ? <p className="auth-form__ok">{message}</p> : null}
      {error ? (
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="auth-form__submit auth-form__submit--ghost"
        disabled={busy || !email}
        onClick={() => {
          void resend();
        }}
      >
        {busy ? "보내는 중…" : "확인 메일 다시 보내기"}
      </button>
    </AuthShell>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <AuthShell title="이메일 확인">
          <p className="auth-shell__copy">불러오는 중…</p>
        </AuthShell>
      }
    >
      <VerifyBody />
    </Suspense>
  );
}
