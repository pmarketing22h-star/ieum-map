"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { InterestsEditSheet } from "@/components/profile/InterestsEditSheet";
import { ProfileEditSheet } from "@/components/profile/ProfileEditSheet";
import {
  INTEREST_CATALOG,
  fetchOwnInterestSlugs,
  loadInterestCatalog,
  type InterestTag,
} from "@/lib/auth/interests";
import { publicMemberLabel, type MemberProfileStub } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";

type Panel = "menu" | "profile" | "interests" | null;

function useProfileOverlayLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.dataset.profileOverlay = "1";
    return () => {
      delete root.dataset.profileOverlay;
    };
  }, [open]);
}

/**
 * Map top-right member menu — nick, pixel avatar, interest tags;
 * edit profile / interests / logout. Guests never see this.
 */
export function ProfileMemberMenu() {
  const router = useRouter();
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const {
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
    refresh,
    signOut,
  } = useAuth();

  const [panel, setPanel] = useState<Panel>(null);
  const [interestTags, setInterestTags] = useState<InterestTag[]>([]);
  const [interestSlugs, setInterestSlugs] = useState<string[]>([]);
  const [interestsLoading, setInterestsLoading] = useState(false);

  const overlayOpen = panel === "profile" || panel === "interests";
  useProfileOverlayLock(overlayOpen);

  // Clear UI on account switch / logout.
  useEffect(() => {
    setPanel(null);
    setInterestSlugs([]);
    setInterestTags([]);
  }, [userId]);

  useEffect(() => {
    if (!userId || !profile?.onboardingCompleted) return;
    let cancelled = false;
    setInterestsLoading(true);
    void (async () => {
      const [catalog, owned] = await Promise.all([
        loadInterestCatalog(),
        fetchOwnInterestSlugs(userId),
      ]);
      if (cancelled) return;
      setInterestTags(catalog.length ? catalog : [...INTEREST_CATALOG]);
      setInterestSlugs(owned ?? []);
      setInterestsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, profile?.onboardingCompleted, profile?.nickname]);

  useEffect(() => {
    if (panel !== "menu") return;
    function onDocPointer(e: MouseEvent | TouchEvent) {
      const el = wrapRef.current;
      if (!el) return;
      if (e.target instanceof Node && !el.contains(e.target)) {
        setPanel(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPanel(null);
    }
    document.addEventListener("mousedown", onDocPointer);
    document.addEventListener("touchstart", onDocPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocPointer);
      document.removeEventListener("touchstart", onDocPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [panel]);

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

  // Wait Auth + profile load — avoid flashing edit on transient null.
  if (!profileReady) {
    return (
      <span className="auth-chrome auth-chrome--muted" aria-live="polite">
        …
      </span>
    );
  }

  const label = publicMemberLabel(profile, userId, user);
  const canEdit =
    Boolean(profile?.persistedToDb) && Boolean(profile?.onboardingCompleted);
  const slugToLabel = new Map(interestTags.map((t) => [t.slug, t.labelKo]));
  const visibleTags = interestSlugs
    .map((s) => ({ slug: s, label: slugToLabel.get(s) ?? s }))
    .slice(0, 8);

  async function afterProfileSaved(_next: MemberProfileStub) {
    setPanel(null);
    await refresh();
  }

  async function afterInterestsSaved() {
    if (userId) {
      const owned = await fetchOwnInterestSlugs(userId);
      setInterestSlugs(owned ?? []);
    }
    setPanel(null);
    await refresh();
  }

  return (
    <div className="auth-chrome auth-chrome--menu" ref={wrapRef}>
      <button
        type="button"
        className="auth-chrome__trigger"
        aria-haspopup="menu"
        aria-expanded={panel === "menu"}
        aria-controls={menuId}
        onClick={() => setPanel((p) => (p === "menu" ? null : "menu"))}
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
      </button>

      {panel === "menu" ? (
        <div
          id={menuId}
          className="profile-menu"
          role="menu"
          aria-label="회원 메뉴"
        >
          <div className="profile-menu__identity">
            {profile?.avatar ? (
              <PixelAvatar
                config={profile.avatar}
                size="md"
                className="profile-menu__avatar"
                title={label}
              />
            ) : null}
            <div className="profile-menu__meta">
              <p className="profile-menu__nick">{label}</p>
              {profile?.bio ? (
                <p className="profile-menu__bio">{profile.bio}</p>
              ) : (
                <p className="profile-menu__bio profile-menu__bio--empty">
                  소개 없음
                </p>
              )}
            </div>
          </div>

          <div className="profile-menu__tags" aria-label="관심사">
            {interestsLoading ? (
              <span className="profile-menu__tag-empty">관심사 불러오는 중…</span>
            ) : visibleTags.length ? (
              visibleTags.map((t) => (
                <span key={t.slug} className="profile-menu__tag">
                  {t.label}
                </span>
              ))
            ) : (
              <span className="profile-menu__tag-empty">관심사 없음</span>
            )}
          </div>

          <div className="profile-menu__actions">
            {canEdit ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="profile-menu__action"
                  onClick={() => setPanel("profile")}
                >
                  닉네임·아바타·소개 수정
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="profile-menu__action"
                  onClick={() => setPanel("interests")}
                >
                  관심사 수정
                </button>
              </>
            ) : (
              <Link
                href="/onboarding"
                role="menuitem"
                className="profile-menu__action profile-menu__action--link"
                onClick={() => setPanel(null)}
              >
                온보딩 이어서 하기
              </Link>
            )}
            <button
              type="button"
              role="menuitem"
              className="profile-menu__action profile-menu__action--danger"
              onClick={() => {
                void (async () => {
                  setPanel(null);
                  await signOut();
                  router.replace("/");
                })();
              }}
            >
              로그아웃
            </button>
          </div>
        </div>
      ) : null}

      {panel === "profile" && profile ? (
        <ProfileEditSheet
          key={`profile-edit-${userId}`}
          user={user}
          profile={profile}
          onCancel={() => setPanel("menu")}
          onSaved={afterProfileSaved}
        />
      ) : null}

      {panel === "interests" ? (
        <InterestsEditSheet
          key={`interests-edit-${userId}`}
          userId={userId}
          nickname={profile?.nickname}
          onCancel={() => setPanel("menu")}
          onSaved={afterInterestsSaved}
        />
      ) : null}
    </div>
  );
}
