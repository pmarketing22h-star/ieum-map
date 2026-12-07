"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import { ensureMemberProfileStub } from "@/lib/auth/profile";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

/**
 * Email confirm / recovery redirect target.
 * Exchanges PKCE code or picks up session from URL hash.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!hasSupabaseAuthEnv()) {
        setError("Supabase Auth 환경이 없어요.");
        return;
      }
      try {
        const sb = getSupabaseAuthClient();
        const url = new URL(window.location.href);
        const code = url.searchParams.get("code");
        if (code) {
          const { error: exchangeError } =
            await sb.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else {
          // Implicit / hash tokens — client detectSessionInUrl handles on init;
          // force a session read.
          const { data, error: sessionError } = await sb.auth.getSession();
          if (sessionError) throw sessionError;
          if (!data.session) {
            // Try parsing hash error from Supabase
            const hash = window.location.hash.replace(/^#/, "");
            const hashParams = new URLSearchParams(hash);
            const errDesc =
              hashParams.get("error_description") || hashParams.get("error");
            if (errDesc) throw new Error(decodeURIComponent(errDesc));
            throw new Error("세션을 만들지 못했어요. 링크가 만료됐을 수 있어요.");
          }
        }
        const { data: userData } = await sb.auth.getUser();
        if (userData.user) {
          await ensureMemberProfileStub(userData.user);
        }
        if (!cancelled) router.replace("/");
      } catch (err) {
        if (!cancelled) setError(mapAuthErrorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (error) {
    return (
      <AuthShell
        title="인증 실패"
        footer={
          <p>
            <Link href="/login">로그인</Link> ·{" "}
            <Link href="/signup">다시 가입</Link>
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
      <p className="auth-shell__copy">이메일 인증을 처리하고 있어요…</p>
    </AuthShell>
  );
}
