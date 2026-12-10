"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InterestStep } from "@/components/onboarding/InterestStep";
import {
  MyRoomActionRail,
  type MyRoomActionId,
} from "@/components/my-room/MyRoomActionRail";
import { MyClubsPanel } from "@/components/my-room/MyClubsPanel";
import { MyRoomHeader } from "@/components/my-room/MyRoomHeader";
import { MyRoomScene } from "@/components/my-room/MyRoomScene";
import { ProfileBasicsEditPanel } from "@/components/my-room/ProfileBasicsEditPanel";
import { WardrobeEditPanel } from "@/components/my-room/WardrobeEditPanel";
import { TreasureChestPanel } from "@/components/my-room/TreasureChestPanel";
import {
  INTEREST_CATALOG,
  fetchOwnInterestSlugs,
  loadInterestCatalog,
  type InterestTag,
} from "@/lib/auth/interests";
import {
  publicMemberLabel,
  type MemberProfileStub,
} from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";
import { fetchClubsList } from "@/lib/clubs/browser-client";
import type { ClubMineCard } from "@/lib/clubs/types";

type Panel = "wardrobe" | "profile" | "interests" | "chest" | "clubs" | null;

/**
 * Phase 5.4.1 / 7.4 / 8.6 — full-page MY ROOM (not a map overlay).
 * Edits stay on /my. Map center/zoom restored via existing view-session on return.
 * Phase 7.4: 보물 상자 · Phase 8.6: 내 클럽 shelf + panel.
 */
export function MyRoomPage() {
  const router = useRouter();
  const {
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
    refresh,
    refreshInterests,
    signOut,
    ownSavedKeys,
    savesReady,
  } = useAuth();

  const [panel, setPanel] = useState<Panel>(null);
  const [interestTags, setInterestTags] = useState<InterestTag[]>([]);
  const [interestSlugs, setInterestSlugs] = useState<string[]>([]);
  const [interestsLoading, setInterestsLoading] = useState(false);
  const [clubCount, setClubCount] = useState(0);
  const [pendingClubCount, setPendingClubCount] = useState(0);

  useEffect(() => {
    setPanel(null);
    setInterestSlugs([]);
    setInterestTags([]);
    setClubCount(0);
    setPendingClubCount(0);
  }, [userId]);

  useEffect(() => {
    if (!ready || !profileReady) return;
    if (!configured) {
      router.replace("/map");
      return;
    }
    if (!user || !userId) return;
    if (profile && !profile.onboardingCompleted) {
      router.replace("/onboarding");
    }
  }, [
    ready,
    profileReady,
    configured,
    user,
    userId,
    profile,
    router,
  ]);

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
    if (!userId || !profile?.onboardingCompleted) return;
    let cancelled = false;
    void (async () => {
      const result = await fetchClubsList({
        mine: true,
        asMember: true,
        limit: 50,
      });
      if (cancelled) return;
      if (!result.ok) {
        setClubCount(0);
        setPendingClubCount(0);
        return;
      }
      let joined = 0;
      for (const c of result.data.clubs) {
        if (typeof (c as ClubMineCard).membership?.role === "string") {
          joined += 1;
        }
      }
      setClubCount(joined);
      setPendingClubCount(result.data.pending_requests.length);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, profile?.onboardingCompleted, panel]);

  if (!ready || !profileReady) {
    return (
      <div className="my-room my-room--loading" aria-live="polite">
        <MyRoomHeader />
        <p>MY ROOM 불러오는 중…</p>
      </div>
    );
  }

  if (!configured || !user || !userId) {
    return (
      <div className="my-room my-room--guest">
        <MyRoomHeader />
        <div className="my-room-guest">
          <h2>로그인이 필요해요</h2>
          <p>
            MY ROOM은 회원만 이용할 수 있어요. Google로 로그인한 뒤 다시 와
            주세요.
          </p>
          <div className="my-room-guest__actions">
            <Link href="/login" className="auth-form__submit">
              로그인
            </Link>
            <Link
              href="/map"
              className="auth-form__submit auth-form__submit--ghost"
            >
              게스트로 지도 보기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!profile?.onboardingCompleted) {
    return (
      <div className="my-room my-room--loading" aria-live="polite">
        <MyRoomHeader />
        <p>온보딩으로 이동 중…</p>
      </div>
    );
  }

  const label = publicMemberLabel(profile, userId);
  const slugToLabel = new Map(interestTags.map((t) => [t.slug, t.labelKo]));
  const visibleTags = interestSlugs.map((s) => ({
    slug: s,
    label: slugToLabel.get(s) ?? s,
  }));

  async function afterSaved(_next?: MemberProfileStub) {
    setPanel(null);
    await refresh();
    await refreshInterests();
    if (userId) {
      const owned = await fetchOwnInterestSlugs(userId);
      setInterestSlugs(owned ?? []);
    }
  }

  function onAction(id: MyRoomActionId) {
    if (id === "wardrobe") setPanel("wardrobe");
    else if (id === "profile") setPanel("profile");
    else if (id === "interests") setPanel("interests");
    else if (id === "saved_places") setPanel("chest");
    else if (id === "clubs") setPanel("clubs");
    else if (id === "logout") {
      void (async () => {
        setPanel(null);
        await signOut();
        router.replace("/");
      })();
    }
  }

  const saveCount = ownSavedKeys?.size ?? 0;

  return (
    <div className="my-room">
      <MyRoomHeader />

      <main className="my-room__main">
        <MyRoomScene
          avatar={profile.avatar}
          nickname={label}
          saveCount={savesReady ? saveCount : 0}
          onOpenChest={() => setPanel("chest")}
          chestDisabled={panel !== null}
          clubCount={clubCount}
          pendingClubCount={pendingClubCount}
          onOpenClubs={() => setPanel("clubs")}
          clubsDisabled={panel !== null}
        />

        <section className="my-room-identity" aria-label="회원 소개">
          <h2 className="my-room-identity__title">{label}의 방</h2>
          {profile.bio ? (
            <p className="my-room-identity__bio">{profile.bio}</p>
          ) : (
            <p className="my-room-identity__bio my-room-identity__bio--empty">
              아직 소개가 없어요. 프로필에서 적어 보세요.
            </p>
          )}
          <div className="my-room-identity__tags" aria-label="관심사">
            {interestsLoading ? (
              <span className="my-room-identity__tag-empty">불러오는 중…</span>
            ) : visibleTags.length ? (
              visibleTags.map((t) => (
                <span key={t.slug} className="my-room-identity__tag">
                  {t.label}
                </span>
              ))
            ) : (
              <span className="my-room-identity__tag-empty">관심사 없음</span>
            )}
          </div>
        </section>

        <MyRoomActionRail onAction={onAction} disabled={panel !== null} />
      </main>

      {panel === "wardrobe" ? (
        <WardrobeEditPanel
          key={`wardrobe-${userId}`}
          user={user}
          profile={profile}
          onCancel={() => setPanel(null)}
          onSaved={afterSaved}
        />
      ) : null}

      {panel === "profile" ? (
        <ProfileBasicsEditPanel
          key={`profile-${userId}`}
          user={user}
          profile={profile}
          onCancel={() => setPanel(null)}
          onSaved={afterSaved}
        />
      ) : null}

      {panel === "interests" ? (
        <div
          className="my-room-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="interests-edit-title"
        >
          <div className="my-room-panel__card my-room-panel__card--wide">
            <InterestStep
              key={`interests-${userId}`}
              userId={userId}
              nickname={profile.nickname}
              mode="edit"
              onBack={() => setPanel(null)}
              onCompleted={() => afterSaved()}
            />
          </div>
        </div>
      ) : null}

      {panel === "chest" ? (
        <TreasureChestPanel
          key={`chest-${userId}`}
          onClose={() => setPanel(null)}
        />
      ) : null}

      {panel === "clubs" ? (
        <MyClubsPanel
          key={`clubs-${userId}`}
          onClose={() => setPanel(null)}
        />
      ) : null}
    </div>
  );
}
