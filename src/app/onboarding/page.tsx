"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { authLog } from "@/lib/auth/auth-log";
import { markOnboardingSoftComplete } from "@/lib/auth/onboarding";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

/**
 * First-login hook — profile/interests UI later (5.2+).
 * Waits for AuthProvider session (getSession + INITIAL_SESSION) before /login.
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user, userId, profile, refresh } = useAuth();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      if (user && userId) {
        authLog("ui", "onboarding_has_user", {
          onboardingDone: Boolean(profile?.onboardingCompleted),
        });
        if (profile?.onboardingCompleted) {
          router.replace("/");
          return;
        }
        if (!cancelled) setChecking(false);
        return;
      }

      if (hasSupabaseAuthEnv()) {
        const { data } = await getSupabaseAuthClient().auth.getSession();
        if (cancelled) return;
        if (data.session?.user) {
          authLog("ui", "onboarding_session_recover");
          await refresh();
          if (!cancelled) setChecking(false);
          return;
        }
      }

      authLog("ui", "onboarding_no_session_to_login");
      if (!cancelled) router.replace("/login");
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, user, userId, profile, router, refresh]);

  function continueToMap() {
    if (userId) markOnboardingSoftComplete(userId);
    router.replace("/");
  }

  if (!ready || checking || !user || !userId) {
    return (
      <AuthShell title="잠시만요">
        <p className="auth-shell__copy">로그인 상태를 확인하고 있어요…</p>
        <div className="auth-loading" aria-hidden>
          <span className="auth-loading__dot" />
          <span className="auth-loading__dot" />
          <span className="auth-loading__dot" />
        </div>
      </AuthShell>
    );
  }

  const label = publicMemberLabel(profile, userId, user);

  return (
    <AuthShell title="환영해요" eyebrow="FIRST STEP">
      <p className="auth-shell__copy">
        <strong>{label}</strong> 님, Google 로그인이 완료됐어요. 닉네임·관심사
        온보딩은 다음 단계에서 이어져요. 지금은 지도를 둘러볼 수 있어요.
      </p>
      <p className="auth-shell__hint">
        Google 이메일은 공개 프로필·채팅·Presence에 표시되지 않아요.
      </p>
      <button type="button" className="auth-form__submit" onClick={continueToMap}>
        지도로 가기
      </button>
      <p className="auth-shell__guest">
        <Link href="/">건너뛰고 게스트처럼 둘러보기</Link>
      </p>
    </AuthShell>
  );
}
