"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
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
 *
 * Phase 8.6.4 — do NOT call refresh() from the gate effect after a profiles
 * hit: refresh flips profileReady false→true and re-entered this effect,
 * remounting InterestStep in a blink loop for new members.
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { ready, user, userId, profile, profileReady, refresh } = useAuth();
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<OnboardingStep>("nickname");
  const [finishError, setFinishError] = useState<string | null>(null);
  /** Once the wizard has painted, keep it mounted across soft profile refresh. */
  const wizardOpenRef = useRef(false);
  const gatedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      if (userId) {
        if (!profileReady) return;

        // Account switch — re-gate for the new uid.
        if (gatedUserIdRef.current && gatedUserIdRef.current !== userId) {
          wizardOpenRef.current = false;
          gatedUserIdRef.current = null;
          setChecking(true);
        }

        // Already in the wizard for this uid: only watch for DB completion
        // (e.g. another tab). Never re-resolve step or call refresh() here —
        // that remounts InterestStep and blinks the screen.
        if (wizardOpenRef.current && gatedUserIdRef.current === userId) {
          if (profile?.onboardingCompleted) {
            router.replace("/home");
            return;
          }
          const remote = await fetchRemoteMemberProfile(userId);
          if (cancelled) return;
          if (remote?.onboardingCompleted) {
            router.replace("/home");
          }
          return;
        }

        const remote = await fetchRemoteMemberProfile(userId);
        if (cancelled) return;

        const effective = remote ?? profile;
        if (effective?.onboardingCompleted) {
          router.replace("/home");
          return;
        }
        setStep(resolveOnboardingStep(effective, userId));
        gatedUserIdRef.current = userId;
        wizardOpenRef.current = true;
        setChecking(false);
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
      wizardOpenRef.current = false;
      gatedUserIdRef.current = null;
      if (!cancelled) router.replace("/");
    })();
    return () => {
      cancelled = true;
    };
    // Depend on userId (not user object) — session user identity churned every soft sync.
  }, [
    ready,
    profileReady,
    userId,
    router,
    profile?.onboardingCompleted,
    refresh,
  ]);

  const eyebrow = useMemo(() => {
    const order: OnboardingStep[] = ["nickname", "avatar", "interests"];
    const idx = order.indexOf(step) + 1;
    const editing = Boolean(profile?.persistedToDb);
    return `${editing ? "PROFILE" : "ONBOARDING"} ${idx}/3 · ${STEP_TITLE[step]}`;
  }, [step, profile?.persistedToDb]);

  // First paint only: wait for Auth + profileReady. After the wizard opens,
  // keep steps mounted while soft refresh briefly clears profileReady.
  if (!ready || !user || !userId) {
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

  if (checking || (!profileReady && !wizardOpenRef.current)) {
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
