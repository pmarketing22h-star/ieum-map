"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth/use-auth";

/**
 * Compact auth status for map chrome.
 * Shows guest CTA or member label + logout. Never treats nickname as auth.
 */
export function AuthChrome() {
  const { ready, configured, user, userId, profile, signOut } = useAuth();

  if (!ready) {
    return (
      <span className="auth-chrome auth-chrome--muted" aria-live="polite">
        …
      </span>
    );
  }

  if (!configured) {
    return (
      <span
        className="auth-chrome auth-chrome--muted"
        title="Supabase Auth env 없음 — 게스트로 이용 가능"
      >
        게스트
      </span>
    );
  }

  if (!user || !userId) {
    return (
      <span className="auth-chrome">
        <Link href="/login" className="auth-chrome__link">
          로그인
        </Link>
        <span className="auth-chrome__sep" aria-hidden>
          ·
        </span>
        <Link href="/signup" className="auth-chrome__link">
          가입
        </Link>
      </span>
    );
  }

  const label =
    profile?.nickname?.trim() ||
    user.email?.split("@")[0] ||
    `회원 ${userId.slice(0, 6)}`;

  return (
    <span className="auth-chrome">
      <span className="auth-chrome__member" title={`uid ${userId}`}>
        {label}
      </span>
      <span className="auth-chrome__sep" aria-hidden>
        ·
      </span>
      <button
        type="button"
        className="auth-chrome__logout"
        onClick={() => {
          void signOut();
        }}
      >
        로그아웃
      </button>
    </span>
  );
}
