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
  prefillAvatar,
  prefillNickname,
  resolveOnboardingStep,
  type OnboardingStep,
} from "@/lib/auth/onboarding";
import { fetchRemoteMemberProfile } from "@/lib/auth/profile";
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
 * Existing DB rows: 「닉네임·아바타 수정」 re-enters steps (UPDATE via save*).
 * Map nav only after DB row exists. Never sets onboarding_completed_at (5.3).
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user, userId, profile, profileReady, refresh } = useAuth();
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<OnboardingStep>("nickname");
  const [finishError, setFinishError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      if (user && userId) {
        // Wait for profiles load — loading null must not force nickname step.
        if (!profileReady) return;

        // Prefer a fresh DB row (Auth UUID) over stale React state / localStorage.
        const remote = await fetchRemoteMemberProfile(userId);
        if (cancelled) return;

        // 5.3 full completion only — returning members may still edit here.
        const effective = remote ?? profile;
        if (effective?.onboardingCompleted) {
          router.replace("/");
          return;
        }
        setStep(resolveOnboardingStep(effective, userId));
        setChecking(false);
        // Sync chrome/label in the background; do not re-enter this effect on refresh.
        if (remote) void refresh();
        return;
      }

      if (hasSupabaseAuthEnv()) {
        const { data } = await getSupabaseAuthClient().auth.getSession();
        if (cancelled) return;
        if (data.session?.user) {
          await refresh();
          return;
        }
      }

      // Logged out → guest map (do not auto-run member onboarding).
      if (!cancelled) router.replace("/");
    })();
    return () => {
      cancelled = true;
    };
    // intentionally omit profile/refresh — branching uses a one-shot DB fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps -- profileReady gates load
  }, [ready, profileReady, user, userId, router]);

  const eyebrow = useMemo(() => {
    const order: OnboardingStep[] = ["nickname", "avatar", "interests"];
    const idx = order.indexOf(step) + 1;
    const editing = Boolean(profile?.persistedToDb);
    return `${editing ? "PROFILE" : "ONBOARDING"} ${idx}/3 · ${STEP_TITLE[step]}`;
  }, [step, profile?.persistedToDb]);

  async function finishToMap() {
    if (!userId) return;
    setFinishError(null);
    setFinishing(true);
    try {
      const remote = await fetchRemoteMemberProfile(userId);
      if (!remote?.persistedToDb || !remote.nickname || !remote.avatar) {
        setFinishError(
          "DB에 프로필이 없어요. 닉네임·아바타를 다시 저장해 주세요. (로컬 초안만으로는 지도로 가지 않아요)",
        );
        setStep(
          !remote?.nickname
            ? "nickname"
            : !remote?.avatar
              ? "avatar"
              : "nickname",
        );
        return;
      }
      markOnboardingSoftComplete(userId);
      router.replace("/");
    } finally {
      setFinishing(false);
    }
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
    <AuthShell
      title={profile?.persistedToDb ? "프로필" : "프로필 만들기"}
      eyebrow={eyebrow}
    >
      {profile?.avatar && profile.persistedToDb ? (
        <div className="onboard-header-avatar" aria-hidden>
          <PixelAvatar config={profile.avatar} size="sm" />
        </div>
      ) : null}

      {finishError ? (
        <p className="auth-form__error" role="alert">
          {finishError}
        </p>
      ) : null}

      {step === "nickname" ? (
        <NicknameStep
          user={user}
          initial={prefillNickname(profile, userId)}
          onDone={async () => {
            await refresh();
            setStep("avatar");
          }}
        />
      ) : null}

      {step === "avatar" ? (
        <AvatarStep
          user={user}
          initial={prefillAvatar(profile, userId)}
          onBack={() => setStep("nickname")}
          onDone={async () => {
            await refresh();
            setStep("interests");
          }}
        />
      ) : null}

      {step === "interests" ? (
        <InterestStubStep
          nickname={profile?.nickname}
          onEditProfile={() => {
            setFinishError(null);
            setStep("nickname");
          }}
          onBack={() => setStep("avatar")}
          onContinue={() => {
            if (!finishing) void finishToMap();
          }}
        />
      ) : null}
    </AuthShell>
  );
}
