"use client";

import Link from "next/link";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";

/**
 * Compact auth status for map chrome.
 * Guest CTA or member label + logout. Never shows Google email.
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
      </span>
    );
  }

  const label = publicMemberLabel(profile, userId, user);

  return (
    <span className="auth-chrome">
      {profile?.avatar ? (
        <PixelAvatar
          config={profile.avatar}
          size="xs"
          className="auth-chrome__avatar"
          title={label}
        />
      ) : null}
      <Link
        href="/onboarding"
        className="auth-chrome__member auth-chrome__link"
        title="닉네임·아바타 수정"
      >
        {label}
      </Link>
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
