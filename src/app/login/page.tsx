"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import { ensureMemberProfileStub } from "@/lib/auth/profile";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    setBusy(true);
    try {
      const sb = getSupabaseAuthClient();
      const { data, error: signError } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signError) {
        setError(mapAuthErrorMessage(signError));
        setBusy(false);
        return;
      }
      if (data.user) {
        // Soft profile stub — no guest room ownership transfer.
        await ensureMemberProfileStub(data.user);
      }
      router.replace(next.startsWith("/") ? next : "/");
    } catch (err) {
      setError(mapAuthErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="로그인"
      eyebrow="PIXEL MEMBER"
      footer={
        <>
          <p>
            계정이 없나요? <Link href="/signup">회원가입</Link>
          </p>
          <p>
            <Link href="/auth/reset">비밀번호를 잊었어요</Link>
          </p>
        </>
      }
    >
      <p className="auth-shell__copy">
        가입한 이메일로 로그인해요. 게스트로 만든 방은 그대로 두고, 로그인해도
        소유권이 바뀌지 않아요.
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
          />
        </label>
        <label className="auth-form__field">
          <span>비밀번호</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? (
          <p className="auth-form__error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="auth-form__submit" disabled={busy}>
          {busy ? "로그인 중…" : "로그인"}
        </button>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <AuthShell title="로그인">
          <p className="auth-shell__copy">불러오는 중…</p>
        </AuthShell>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
