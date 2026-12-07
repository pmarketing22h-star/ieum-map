"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { markOnboardingSoftComplete } from "@/lib/auth/onboarding";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";

/**
 * Phase 5.1.1 onboarding hook — profile/interests UI comes later (5.2+).
 * First Google login lands here; returning users skip via onboarding flag.
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user, userId, profile } = useAuth();

  useEffect(() => {
    if (!ready) return;
    if (!user || !userId) {
      router.replace("/login");
      return;
    }
    if (profile?.onboardingCompleted) {
      router.replace("/");
    }
  }, [ready, user, userId, profile, router]);

  function continueToMap() {
    if (userId) markOnboardingSoftComplete(userId);
    router.replace("/");
  }

  const label =
    userId && user
      ? publicMemberLabel(profile, userId, user)
      : "이음 멤버";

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
