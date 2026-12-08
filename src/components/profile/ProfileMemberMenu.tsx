"use client";

import Link from "next/link";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";

/**
 * Map top-right member chrome — opens full-page MY ROOM (/my).
 * Edits live on /my only (Phase 5.4.1). Guests see login.
 */
export function ProfileMemberMenu() {
  const { ready, configured, user, userId, profile, profileReady } = useAuth();

  if (!ready || !configured) {
    return (
      <span className="auth-chrome auth-chrome--muted" aria-live="polite">
        {ready ? "게스트" : "…"}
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

  if (!profileReady) {
    return (
      <span className="auth-chrome auth-chrome--muted" aria-live="polite">
        …
      </span>
    );
  }

  const label = publicMemberLabel(profile, userId, user);
  const href =
    profile?.persistedToDb && profile.onboardingCompleted
      ? "/my"
      : "/onboarding";
  const title =
    href === "/my" ? "MY ROOM 열기" : "온보딩 이어서 하기";

  return (
    <Link
      href={href}
      className="auth-chrome auth-chrome--menu auth-chrome__trigger"
      title={title}
      aria-label={title}
    >
      {profile?.avatar ? (
        <PixelAvatar
          config={profile.avatar}
          size="xs"
          className="auth-chrome__avatar"
          title={label}
        />
      ) : null}
      <span className="auth-chrome__member">{label}</span>
    </Link>
  );
}
