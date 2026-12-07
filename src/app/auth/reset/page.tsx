"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import {
  authResetUrl,
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"request" | "update">("request");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasSupabaseAuthEnv()) return;
    const sb = getSupabaseAuthClient();
    // Recovery links land with a session (or code on callback). If already
    // signed in via recovery, show update form.
    void sb.auth.getSession().then(({ data }) => {
      if (data.session) setMode("update");
    });
    const { data } = sb.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setMode("update");
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function requestReset(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!hasSupabaseAuthEnv()) {
      setError("Supabase Auth 환경이 없어요.");
      return;
    }
    setBusy(true);
    try {
      const sb = getSupabaseAuthClient();
      const { error: resetError } = await sb.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: authResetUrl() },
      );
      if (resetError) {
        setError(mapAuthErrorMessage(resetError));
      } else {
        setMessage(
          "비밀번호 재설정 메일을 보냈어요. 받은편지함의 링크를 확인해 주세요.",
        );
      }
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (password.length < 6) {
      setError("비밀번호는 6자 이상으로 입력해 주세요.");
      return;
    }
    setBusy(true);
    try {
      const sb = getSupabaseAuthClient();
      const { error: updateError } = await sb.auth.updateUser({ password });
      if (updateError) {
        setError(mapAuthErrorMessage(updateError));
      } else {
        setMessage("비밀번호를 바꿨어요. 지도로 이동할 수 있어요.");
      }
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={mode === "request" ? "비밀번호 재설정" : "새 비밀번호"}
      eyebrow="RESET"
      footer={
        <p>
          <Link href="/login">로그인으로</Link>
        </p>
      }
    >
      {mode === "request" ? (
        <>
          <p className="auth-shell__copy">
            가입 이메일로 재설정 링크를 보내드려요. Preview 기본 메일은 팀
            주소·발송 한도에 막힐 수 있어요.
          </p>
          <form className="auth-form" onSubmit={requestReset}>
            <label className="auth-form__field">
              <span>이메일</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {error ? (
              <p className="auth-form__error" role="alert">
                {error}
              </p>
            ) : null}
            {message ? <p className="auth-form__ok">{message}</p> : null}
            <button type="submit" className="auth-form__submit" disabled={busy}>
              {busy ? "보내는 중…" : "재설정 메일 보내기"}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="auth-shell__copy">새 비밀번호를 입력해 주세요.</p>
          <form className="auth-form" onSubmit={updatePassword}>
            <label className="auth-form__field">
              <span>새 비밀번호 (6자 이상)</span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error ? (
              <p className="auth-form__error" role="alert">
                {error}
              </p>
            ) : null}
            {message ? (
              <p className="auth-form__ok">
                {message} <Link href="/">지도로</Link>
              </p>
            ) : null}
            <button type="submit" className="auth-form__submit" disabled={busy}>
              {busy ? "저장 중…" : "비밀번호 저장"}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
