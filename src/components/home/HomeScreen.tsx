"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { HomeSpaceCard } from "@/components/home/HomeSpaceCard";
import { ClubComingSoon } from "@/components/nav/ClubComingSoon";
import { IeumAppNav } from "@/components/nav/IeumAppNav";
import { APP_PATHS } from "@/lib/auth/app-paths";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";

/**
 * Phase 7.7 — I:EUM HOME hub (no map engine).
 * Guests: public-only (cards + login). Members: nickname + pixel avatar.
 */
export function HomeScreen() {
  const router = useRouter();
  const { ready, configured, user, userId, profile, profileReady } = useAuth();
  const [clubOpen, setClubOpen] = useState(false);

  const sessionResolved =
    ready && (!configured || !user || !userId || profileReady);

  // Incomplete members → onboarding (do not flash private HOME chrome).
  useEffect(() => {
    if (!ready || !configured) return;
    if (!user || !userId || !profileReady) return;
    if (profile && !profile.onboardingCompleted) {
      router.replace(APP_PATHS.onboarding);
    }
  }, [
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
    router,
  ]);

  const isMember = Boolean(configured && user && userId && profileReady);
  const isComplete = Boolean(isMember && profile?.onboardingCompleted);
  const showGuest = sessionResolved && !isMember;
  const showMember = isComplete;
  const showResolving =
    !sessionResolved ||
    (isMember && profile && !profile.onboardingCompleted);

  const nick =
    showMember && userId ? publicMemberLabel(profile, userId) : null;
  const avatar = showMember ? profile?.avatar ?? null : null;

  return (
    <div className="ieum-home">
      <div className="ieum-home__atmosphere" aria-hidden />
      <IeumAppNav active="home" variant="page" />

      <main className="ieum-home__main">
        {showResolving ? (
          <div className="ieum-home__resolving" aria-live="polite">
            <p>HOME을 준비하고 있어요…</p>
            <div className="auth-loading" aria-hidden>
              <span className="auth-loading__dot" />
              <span className="auth-loading__dot" />
              <span className="auth-loading__dot" />
            </div>
          </div>
        ) : (
          <>
            <header className="ieum-home__hero">
              {showMember ? (
                <div className="ieum-home__identity">
                  {avatar ? (
                    <PixelAvatar
                      config={avatar}
                      size="md"
                      className="ieum-home__avatar"
                      title={nick ?? undefined}
                    />
                  ) : null}
                  <p className="ieum-home__hello">
                    안녕하세요, <strong>{nick}</strong>님
                  </p>
                </div>
              ) : (
                <div className="ieum-home__identity ieum-home__identity--guest">
                  <p className="ieum-home__hello">
                    게스트로 둘러보는 중이에요.
                  </p>
                  <p className="ieum-home__guest-cta">
                    <Link href={APP_PATHS.landing}>Google로 로그인</Link>
                    하면 닉네임·픽셀 아바타와 함께 HOME을 채울 수 있어요.
                  </p>
                </div>
              )}
              <h1 className="ieum-home__headline">
                오늘은 어떤 이음을 만나볼까요?
              </h1>
              <p className="ieum-home__sub">
                당신의 취향으로 채워가는 작은 세상.
              </p>
            </header>

            <section
              className="ieum-home__grid"
              aria-label="이음 공간으로 이동"
            >
              <HomeSpaceCard
                id="map"
                title="MAP"
                description="새로운 장소, 새로운 순간, 새로운 인연."
                artSrc="/brand/home-card-map.svg"
                artAlt="픽셀 마을과 길이 이어진 지도"
                href={APP_PATHS.map}
                featured
                accent="forest"
              />
              <HomeSpaceCard
                id="my"
                title="MY ROOM"
                description="나의 취향과 소중한 보물을 담는 공간."
                artSrc="/brand/home-card-room.svg"
                artAlt="픽셀로 그린 나의 작은 방"
                href={APP_PATHS.my}
                accent="wood"
              />
              <HomeSpaceCard
                id="club"
                title="CLUB"
                description="같은 취향을 가진 사람들과 이어지는 공간."
                artSrc="/brand/home-card-club.svg"
                artAlt="픽셀 커뮤니티 공간 (준비 중)"
                accent="sage"
                badge="곧 만나요"
                onActivate={() => setClubOpen(true)}
              />
              <HomeSpaceCard
                id="for-you"
                title="FOR YOU"
                description="당신의 취향에 맞는 특별한 발견."
                artSrc="/brand/home-card-foryou.svg"
                artAlt="보라빛 별빛이 있는 FOR YOU"
                href={APP_PATHS.forYou}
                accent="lavender"
              />
            </section>

            {showGuest ? (
              <p className="ieum-home__public-note">
                게스트도 MAP은 둘러볼 수 있어요. MY ROOM · FOR YOU는 로그인 후
                열려요.
              </p>
            ) : null}
          </>
        )}
      </main>

      <ClubComingSoon open={clubOpen} onClose={() => setClubOpen(false)} />
    </div>
  );
}
