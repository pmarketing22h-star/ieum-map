"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { AvatarStep } from "@/components/onboarding/AvatarStep";
import { InterestStep } from "@/components/onboarding/InterestStep";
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
  interests: "관심사",
};

/**
 * Phase 5.3 / 7.7 — nickname → avatar → interests → HOME.
 * Interests complete only via complete_member_onboarding RPC (DB).
 * Existing DB nick+avatar → start at interests (no forced nick reset).
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user, userId, profile, profileReady, refresh } = useAuth();
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<OnboardingStep>("nickname");
  const [finishError, setFinishError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      if (user && userId) {
        if (!profileReady) return;

        const remote = await fetchRemoteMemberProfile(userId);
        if (cancelled) return;

        const effective = remote ?? profile;
        if (effective?.onboardingCompleted) {
          router.replace("/home");
          return;
        }
        setStep(resolveOnboardingStep(effective, userId));
        setChecking(false);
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

      // No session → landing (not map) so guests see first-login brand.
      if (!cancelled) router.replace("/");
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot DB fetch
  }, [ready, profileReady, user, userId, router]);

  const eyebrow = useMemo(() => {
    const order: OnboardingStep[] = ["nickname", "avatar", "interests"];
    const idx = order.indexOf(step) + 1;
    const editing = Boolean(profile?.persistedToDb);
    return `${editing ? "PROFILE" : "ONBOARDING"} ${idx}/3 · ${STEP_TITLE[step]}`;
  }, [step, profile?.persistedToDb]);

  // Block wizard until Auth + profileReady — never route with a stale uid profile.
  if (!ready || !profileReady || checking || !user || !userId) {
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
      title={
        step === "interests"
          ? "관심사"
          : profile?.persistedToDb
            ? "프로필"
            : "프로필 만들기"
      }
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
        <InterestStep
          userId={userId}
          nickname={profile?.nickname}
          onEditProfile={() => {
            setFinishError(null);
            setStep("nickname");
          }}
          onBack={() => setStep("avatar")}
          onCompleted={async () => {
            setFinishError(null);
            markOnboardingSoftComplete(userId);
            await refresh();
            const remote = await fetchRemoteMemberProfile(userId);
            if (!remote?.onboardingCompleted) {
              setFinishError(
                "온보딩 완료가 DB에 없어요. SQL 007 적용·네트워크를 확인한 뒤 다시 시도해 주세요.",
              );
              return;
            }
            router.replace("/home");
          }}
        />
      ) : null}
    </AuthShell>
  );
}
