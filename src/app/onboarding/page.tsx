"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { AvatarStep } from "@/components/onboarding/AvatarStep";
import { InterestStubStep } from "@/components/onboarding/InterestStubStep";
import { NicknameStep } from "@/components/onboarding/NicknameStep";
import {
  markOnboardingSoftComplete,
  resolveOnboardingStep,
  type OnboardingStep,
} from "@/lib/auth/onboarding";
import { useAuth } from "@/lib/auth/use-auth";
import {
  getSupabaseAuthClient,
  hasSupabaseAuthEnv,
} from "@/lib/supabase/auth-client";

const STEP_TITLE: Record<OnboardingStep, string> = {
  nickname: "닉네임",
  avatar: "픽셀 아바타",
  interests: "관심사 (곧)",
};

/**
 * Phase 5.2 — nickname → avatar → interest stub → map.
 * Does NOT set onboarding_completed_at (Phase 5.3).
 * Incomplete profile never blocks guest map (`/` link always open).
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user, userId, profile, refresh } = useAuth();
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<OnboardingStep>("nickname");

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      if (user && userId) {
        if (profile?.onboardingCompleted) {
          router.replace("/");
          return;
        }
        if (!cancelled) {
          setStep(resolveOnboardingStep(profile, userId));
          setChecking(false);
        }
        return;
      }

      if (hasSupabaseAuthEnv()) {
        const { data } = await getSupabaseAuthClient().auth.getSession();
        if (cancelled) return;
        if (data.session?.user) {
          await refresh();
          if (!cancelled) setChecking(false);
          return;
        }
      }

      if (!cancelled) router.replace("/login");
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, user, userId, profile, router, refresh]);

  const eyebrow = useMemo(() => {
    const order: OnboardingStep[] = ["nickname", "avatar", "interests"];
    const idx = order.indexOf(step) + 1;
    return `ONBOARDING ${idx}/3 · ${STEP_TITLE[step]}`;
  }, [step]);

  function finishToMap() {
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

  return (
    <AuthShell title="프로필 만들기" eyebrow={eyebrow}>
      {profile?.avatar ? (
        <div className="onboard-header-avatar" aria-hidden>
          <PixelAvatar config={profile.avatar} size="sm" />
        </div>
      ) : null}

      {step === "nickname" ? (
        <NicknameStep
          user={user}
          initial={profile?.nickname ?? ""}
          onDone={async () => {
            await refresh();
            setStep("avatar");
          }}
        />
      ) : null}

      {step === "avatar" ? (
        <AvatarStep
          user={user}
          initial={profile?.avatar}
          onBack={() => setStep("nickname")}
          onDone={async () => {
            await refresh();
            setStep("interests");
          }}
        />
      ) : null}

      {step === "interests" ? (
        <InterestStubStep
          onBack={() => setStep("avatar")}
          onContinue={finishToMap}
        />
      ) : null}
    </AuthShell>
  );
}
