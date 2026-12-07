"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { mapAuthErrorMessage } from "@/lib/auth/errors";
import { resolvePostAuthPath } from "@/lib/auth/onboarding";
import { ensureMemberProfileStub, fetchMemberProfile } from "@/lib/auth/profile";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

/**
 * Google OAuth redirect target (PKCE code exchange).
 * First login → /onboarding hook; returning (onboarding flag) → map.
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
        const oauthError =
          url.searchParams.get("error_description") ||
          url.searchParams.get("error");
        if (oauthError) {
          throw new Error(decodeURIComponent(oauthError));
        }
        const code = url.searchParams.get("code");
        if (code) {
          const { error: exchangeError } =
            await sb.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else {
          const { data, error: sessionError } = await sb.auth.getSession();
          if (sessionError) throw sessionError;
          if (!data.session) {
            const hash = window.location.hash.replace(/^#/, "");
            const hashParams = new URLSearchParams(hash);
            const errDesc =
              hashParams.get("error_description") || hashParams.get("error");
            if (errDesc) throw new Error(decodeURIComponent(errDesc));
            throw new Error(
              "세션을 만들지 못했어요. Google 로그인을 다시 시도해 주세요.",
            );
          }
        }
        const { data: userData } = await sb.auth.getUser();
        const user = userData.user;
        if (!user) {
          throw new Error("사용자 정보를 읽지 못했어요.");
        }
        const stub = await ensureMemberProfileStub(user);
        const profile =
          stub.profile ?? (await fetchMemberProfile(user.id));
        const next = resolvePostAuthPath(profile, user.id);
        if (!cancelled) router.replace(next);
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
      <p className="auth-shell__copy">Google 로그인을 처리하고 있어요…</p>
    </AuthShell>
  );
}
