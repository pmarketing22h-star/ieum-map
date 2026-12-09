"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { APP_PATHS, legacyRootMapRedirect } from "@/lib/auth/app-paths";
import { startGoogleOAuth } from "@/lib/auth/google";
import { resolvePostAuthPath } from "@/lib/auth/onboarding";
import { useAuth } from "@/lib/auth/use-auth";

/**
 * Phase 7.6 — first-login landing.
 * Waits for Auth + profile before CTA / redirect (no guest↔member flash).
 */
export function LandingScreen() {
  const router = useRouter();
  const { ready, user, userId, profile, profileReady, configured } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legacyPending, setLegacyPending] = useState(false);
  const clickLock = useRef(false);

  // Compat: old `/?event=` · `/?place=` · `/?room=` → `/map?…`.
  useEffect(() => {
    const target = legacyRootMapRedirect(
      new URLSearchParams(window.location.search),
    );
    if (!target) return;
    setLegacyPending(true);
    window.location.replace(target);
  }, []);

  const sessionResolved =
    ready && (!configured || !user || !userId || profileReady);

  useEffect(() => {
    if (legacyPending) return;
    if (!ready || !configured) return;
    if (!user || !userId || !profileReady) return;
    router.replace(resolvePostAuthPath(profile, userId));
  }, [
    legacyPending,
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
    router,
  ]);
  async function handleGoogle() {
    if (clickLock.current || busy) return;
    clickLock.current = true;
    setError(null);
    setBusy(true);
    const { error: oauthError } = await startGoogleOAuth();
    if (oauthError) {
      setError(oauthError);
      setBusy(false);
      clickLock.current = false;
    }
  }

  const showSignedInRedirect =
    Boolean(configured && user && userId && profileReady);

  return (
    <div className="ieum-landing">
      <div className="ieum-landing__atmosphere" aria-hidden />
      <main className="ieum-landing__main">
        <header className="ieum-landing__hero">
          {/* eslint-disable-next-line @next/next/no-img-element -- original brand SVG */}
          <img
            className="ieum-landing__logo"
            src="/brand/ieum-logo.svg"
            alt="I:EUM"
            width={280}
            height={84}
          />
          <h1 className="ieum-landing__slogan">당신의 이음을 이어가세요.</h1>
          <p className="ieum-landing__sub">
            취향이 닿는 곳, 인연이 시작되는 곳.
          </p>
        </header>

        <div className="ieum-landing__art-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element -- original landscape SVG */}
          <img
            className="ieum-landing__art"
            src="/brand/ieum-pixel-landscape.svg"
            alt="따뜻한 픽셀 마을과 길이 이어진 풍경"
            width={640}
            height={280}
          />
        </div>

        <section className="ieum-landing__cta" aria-live="polite">
          {legacyPending || !sessionResolved || showSignedInRedirect ? (
            <div className="ieum-landing__resolving">
              <p>
                {legacyPending
                  ? "지도로 연결 중…"
                  : showSignedInRedirect
                    ? "HOME으로 이동 중…"
                    : "로그인 상태를 확인하고 있어요…"}
              </p>
              <div className="auth-loading" aria-hidden>
                <span className="auth-loading__dot" />
                <span className="auth-loading__dot" />
                <span className="auth-loading__dot" />
              </div>
            </div>
          ) : (
            <>
              {error ? (
                <p className="auth-form__error" role="alert">
                  {error}
                </p>
              ) : null}
              <button
                type="button"
                className="auth-google-btn ieum-landing__google"
                disabled={busy || !ready}
                aria-busy={busy}
                onClick={() => {
                  void handleGoogle();
                }}
              >
                <span className="auth-google-btn__mark" aria-hidden>
                  G
                </span>
                {busy
                  ? "Google로 이동 중…"
                  : !ready
                    ? "준비 중…"
                    : "Google로 계속하기"}
              </button>
              <p className="ieum-landing__guest">
                <Link href={APP_PATHS.map}>게스트로 지도 둘러보기</Link>
              </p>
              {busy ? (
                <p className="ieum-landing__hint">
                  창을 닫거나 취소하면 이 화면으로 돌아올 수 있어요.
                </p>
              ) : null}
            </>
          )}
        </section>

        <section className="ieum-landing__below">
          <h2 className="ieum-landing__below-title">
            일상 속 작은 취향, 새로운 이음.
          </h2>
          <p className="ieum-landing__below-body">
            좋아하는 장소를 발견하고,
            <br />
            같은 취향을 가진 사람을 만나고,
            <br />
            함께하고 싶은 순간을 만들어 보세요.
            <br />
            이음은 당신의 일상과 세상을 연결합니다.
          </p>
          <p className="ieum-landing__footer">Connect your world, I:EUM.</p>
        </section>
      </main>
    </div>
  );
}
