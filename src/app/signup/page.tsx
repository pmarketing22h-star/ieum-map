"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import {
  authCallbackUrl,
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!hasSupabaseAuthEnv()) {
      setError(
        "Auth용 Supabase 환경 변수가 없어요. Preview에 URL/anon 키를 확인해 주세요.",
      );
      return;
    }
    if (password.length < 6) {
      setError("비밀번호는 6자 이상으로 입력해 주세요.");
      return;
    }
    setBusy(true);
    try {
      const sb = getSupabaseAuthClient();
      const nick = nickname.trim().slice(0, 16);
      const { data, error: signError } = await sb.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: authCallbackUrl(),
          data: nick ? { nickname: nick } : {},
        },
      });
      if (signError) {
        setError(mapAuthErrorMessage(signError));
        setBusy(false);
        return;
      }
      // If email confirm is off, session may exist; still send to verify notice.
      const needsVerify = !data.session;
      router.push(
        needsVerify
          ? `/auth/verify?email=${encodeURIComponent(email.trim())}`
          : "/",
      );
    } catch (err) {
      setError(mapAuthErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="회원가입"
      eyebrow="PIXEL MEMBER"
      footer={
        <p>
          이미 계정이 있나요? <Link href="/login">로그인</Link>
        </p>
      }
    >
      <p className="auth-shell__copy">
        이메일로 가입해요. 지도·행사는 게스트로도 둘러볼 수 있어요. 닉네임은
        표시용이며, 로그인 신원은 계정의 uid예요.
      </p>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="auth-form__field">
          <span>이메일</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </label>
        <label className="auth-form__field">
          <span>비밀번호 (6자 이상)</span>
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label className="auth-form__field">
          <span>닉네임 (선택 · 회원 표시용)</span>
          <input
            type="text"
            maxLength={16}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="예: pixel_mina"
          />
        </label>
        {error ? (
          <p className="auth-form__error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="auth-form__submit" disabled={busy}>
          {busy ? "가입 중…" : "가입하기"}
        </button>
      </form>
    </AuthShell>
  );
}
