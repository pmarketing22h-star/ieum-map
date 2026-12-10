"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { APP_PATHS } from "@/lib/auth/app-paths";
import {
  completeOAuthCallback,
  navigateAfterOAuthSuccess,
} from "@/lib/auth/oauth-callback";
import {
  clearOAuthStartedFromStandalone,
  readStandaloneSignals,
  shouldShowPwaOAuthReturnGuidance,
} from "@/lib/pwa/oauth-bridge";

/**
 * Google OAuth redirect target.
 * Exchange once → hard navigate only after session ready.
 * Phase 10.0.1 — if iOS handed a PWA-started login into Safari chrome, show
 * reopen-home-icon guidance instead of silently leaving the user in a browser tab.
 */
export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Google 로그인을 처리하고 있어요…");
  const [pwaReturn, setPwaReturn] = useState<{
    nextPath: string;
    signals: ReturnType<typeof readStandaloneSignals>;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const href = window.location.href;
      const result = await completeOAuthCallback(href);
      if (!result.ok) {
        if (alive) setError(result.error);
        return;
      }

      const showPwaGuidance = shouldShowPwaOAuthReturnGuidance(href);
      clearOAuthStartedFromStandalone();

      if (showPwaGuidance) {
        // Session is persisted in this browsing context. iOS often cannot
        // re-enter the Home Screen web app mid-flow — guide a relaunch.
        if (alive) {
          setStatus("로그인 완료!");
          setPwaReturn({
            nextPath: result.nextPath,
            signals: readStandaloneSignals(),
          });
        }
        return;
      }

      if (alive) setStatus("로그인 완료! 이동 중…");
      navigateAfterOAuthSuccess(result.nextPath);
    })();
    return () => {
      alive = false;
    };
  }, []);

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

  if (pwaReturn) {
    return (
      <AuthShell
        title="로그인 완료"
        eyebrow="I:EUM APP"
        footer={
          <p>
            <button
              type="button"
              className="auth-shell__text-btn"
              onClick={() => {
                navigateAfterOAuthSuccess(pwaReturn.nextPath);
              }}
            >
              이 탭에서 계속하기
            </button>
          </p>
        }
      >
        <p className="auth-shell__copy" role="status">
          Google 로그인이 끝났어요. iOS는 홈 화면 앱에서 Google로 나갈 때 Safari
          창으로 바뀌는 경우가 많아요 — 앱 안으로 자동으로 돌아오진 않아요.
        </p>
        <ol className="ieum-pwa-oauth__steps">
          <li>
            이 Safari 탭을 닫거나 내려 두세요
          </li>
          <li>
            홈 화면의 <strong>I:EUM</strong> 아이콘을 다시 눌러 주세요
          </li>
          <li>다시 열면 로그인 상태가 이어질 수 있어요</li>
        </ol>
        <p className="auth-shell__hint">
          홈 화면 앱을 열었는데 아직 게스트라면, 앱 안에서 한 번 더 Google
          로그인해 주세요. (iOS가 Safari와 홈 화면 앱 저장소를 나누는 경우의
          플랫폼 제한이에요.)
        </p>
        <p className="auth-shell__hint ieum-pwa-oauth__debug" aria-hidden>
          standalone={String(pwaReturn.signals.combined)} · display-mode=
          {String(pwaReturn.signals.displayModeStandalone)} ·
          navigator.standalone=
          {String(pwaReturn.signals.navigatorStandalone)}
        </p>
        <p className="auth-shell__copy">
          <Link href={APP_PATHS.home}>HOME으로 이동</Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="확인 중">
      <p className="auth-shell__copy" aria-live="polite">
        {status}
      </p>
      <div className="auth-loading" aria-hidden>
        <span className="auth-loading__dot" />
        <span className="auth-loading__dot" />
        <span className="auth-loading__dot" />
      </div>
    </AuthShell>
  );
}
