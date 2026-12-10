"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import { publicMemberLabel } from "@/lib/auth/profile";
import { useAuth } from "@/lib/auth/use-auth";
import { fetchClubsList } from "@/lib/clubs/browser-client";
import type { ClubPublicCard } from "@/lib/clubs/types";
import { fetchEventsList } from "@/lib/events/client";
import type { IeumEventView } from "@/lib/events/types";
import { useMapActiveRooms } from "@/lib/map/use-map-active-rooms";
import {
  rankClubsForYou,
  rankEventsForYou,
  rankRoomsForYou,
} from "@/lib/matching";
import { fetchRooms } from "@/lib/rooms/client";
import type { Room } from "@/lib/rooms/types";
import { ForYouClubCard } from "./ForYouClubCard";
import { ForYouEventCard } from "./ForYouEventCard";
import { ForYouHeader } from "./ForYouHeader";
import { ForYouRoomCard } from "./ForYouRoomCard";

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

/**
 * Phase 6.3 / 8.6 — personal FOR YOU recommendations.
 * Reuses Auth-cached ownInterestSlugs + matchInterests. Guests get CTA only.
 * Phase 8.6 adds active club recs (exclude ended + already joined).
 */
export function ForYouPage() {
  const router = useRouter();
  const {
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
    ownInterestSlugs,
    interestsReady,
  } = useAuth();
  const { counts: activeCounts } = useMapActiveRooms();

  const [events, setEvents] = useState<IeumEventView[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [clubs, setClubs] = useState<ClubPublicCard[]>([]);
  const [joinedClubIds, setJoinedClubIds] = useState<Set<string>>(new Set());
  const [loadingFeed, setLoadingFeed] = useState(true);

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
  }, [ready, profileReady, configured, user, userId, profile, router]);

  // Load events + rooms + clubs once per mount (and when member session appears).
  // Match ranking re-runs when ownInterestSlugs changes (MY ROOM edit / refresh).
  useEffect(() => {
    let cancelled = false;
    setLoadingFeed(true);
    void (async () => {
      const [eventPayload, roomList, clubList, mineList] = await Promise.all([
        fetchEventsList(),
        fetchRooms().catch(() => [] as Room[]),
        fetchClubsList({ limit: 50, asMember: true }).catch(() => null),
        fetchClubsList({ mine: true, asMember: true, limit: 50 }).catch(
          () => null,
        ),
      ]);
      if (cancelled) return;
      setEvents(eventPayload.events);
      setRooms(roomList);
      setClubs(clubList?.ok ? (clubList.data.clubs as ClubPublicCard[]) : []);
      const joined = new Set<string>();
      if (mineList?.ok) {
        for (const club of mineList.data.clubs) {
          if (club?.id) joined.add(club.id);
        }
      }
      setJoinedClubIds(joined);
      setLoadingFeed(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const matchedEvents = useMemo(
    () => rankEventsForYou(ownInterestSlugs, events),
    [ownInterestSlugs, events],
  );

  const matchedRooms = useMemo(
    () => rankRoomsForYou(ownInterestSlugs, rooms, activeCounts),
    [ownInterestSlugs, rooms, activeCounts],
  );

  const matchedClubs = useMemo(
    () => rankClubsForYou(ownInterestSlugs, clubs, joinedClubIds),
    [ownInterestSlugs, clubs, joinedClubIds],
  );

  if (!ready || !profileReady) {
    return (
      <div className="for-you for-you--loading" aria-live="polite">
        <ForYouHeader />
        <p>FOR YOU 불러오는 중…</p>
      </div>
    );
  }

  if (!configured || !user || !userId) {
    return (
      <div className="for-you for-you--guest">
        <ForYouHeader />
        <div className="for-you-guest">
          <h2>로그인이 필요해요</h2>
          <p>
            FOR YOU는 내 관심사로 문화행사·채팅방·클럽을 골라 주는 회원 전용
            페이지예요. 지도는 게스트로도 볼 수 있어요.
          </p>
          <div className="for-you-guest__actions">
            <Link href="/login" className="auth-form__submit">
              로그인 · 관심사 설정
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
      <div className="for-you for-you--loading" aria-live="polite">
        <ForYouHeader />
        <p>온보딩으로 이동 중…</p>
      </div>
    );
  }

  const nick = publicMemberLabel(profile, userId);
  const interestTags = (ownInterestSlugs ?? []).map((slug) => ({
    slug,
    label: SLUG_LABEL.get(slug) ?? slug,
  }));
  const hasInterests = interestTags.length > 0;
  const emptyAll =
    hasInterests &&
    !loadingFeed &&
    matchedEvents.length === 0 &&
    matchedRooms.length === 0 &&
    matchedClubs.length === 0;

  return (
    <div className="for-you">
      <ForYouHeader />

      <main className="for-you__main">
        <section className="for-you-welcome" aria-label="환영">
          <p className="for-you-welcome__hello">
            안녕, <strong>{nick}</strong>
          </p>
          <p className="for-you-welcome__sub">
            관심사에 맞는 문화행사·채팅방·클럽을 모아 봤어요.
          </p>

          <div className="for-you-welcome__tags" aria-label="내 관심사">
            {!interestsReady ? (
              <span className="for-you-welcome__tag-empty">불러오는 중…</span>
            ) : hasInterests ? (
              interestTags.map((t) => (
                <span key={t.slug} className="for-you-welcome__tag">
                  {t.label}
                </span>
              ))
            ) : (
              <span className="for-you-welcome__tag-empty">
                아직 관심사가 없어요
              </span>
            )}
          </div>

          <Link href="/my" className="for-you-welcome__edit">
            MY ROOM에서 관심사 수정
          </Link>
        </section>

        {!hasInterests && interestsReady ? (
          <section className="for-you-empty" aria-live="polite">
            <h2>관심사를 골라 주세요</h2>
            <p>
              MY ROOM에서 취향 태그를 설정하면, 맞는 행사·채팅방·클럽이 여기에
              나타나요. 가짜 추천은 만들지 않아요.
            </p>
            <Link href="/my" className="for-you-card__btn for-you-card__btn--map">
              MY ROOM 열기
            </Link>
          </section>
        ) : null}

        {hasInterests ? (
          <>
            <section
              className="for-you-section"
              aria-labelledby="for-you-events-title"
            >
              <header className="for-you-section__head">
                <h2 id="for-you-events-title">취향에 딱 맞는 문화행사</h2>
                <p>TourAPI · 서울 문화행사 · 진행/예정만</p>
              </header>

              {loadingFeed ? (
                <p className="for-you-section__loading">행사 불러오는 중…</p>
              ) : matchedEvents.length === 0 ? (
                <p className="for-you-section__empty">
                  지금 취향과 맞는 진행·예정 행사가 없어요.
                </p>
              ) : (
                <ul className="for-you-list">
                  {matchedEvents.map((item) => (
                    <li key={item.event.id}>
                      <ForYouEventCard item={item} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              className="for-you-section"
              aria-labelledby="for-you-rooms-title"
            >
              <header className="for-you-section__head">
                <h2 id="for-you-rooms-title">나와 취향이 비슷한 채팅방</h2>
                <p>방 공개 관심사 태그 · 다른 회원 취향은 보이지 않아요</p>
              </header>

              {loadingFeed ? (
                <p className="for-you-section__loading">채팅방 불러오는 중…</p>
              ) : matchedRooms.length === 0 ? (
                <p className="for-you-section__empty">
                  관심사가 겹치는 채팅방이 아직 없어요.
                </p>
              ) : (
                <ul className="for-you-list">
                  {matchedRooms.map((item) => (
                    <li key={item.room.id}>
                      <ForYouRoomCard item={item} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              className="for-you-section"
              aria-labelledby="for-you-clubs-title"
            >
              <header className="for-you-section__head">
                <h2 id="for-you-clubs-title">취향이 맞는 클럽</h2>
                <p>
                  진행 중 클럽 · 관심사 겹침만 · 이미 가입한 클럽은 빼 드려요
                </p>
              </header>

              {loadingFeed ? (
                <p className="for-you-section__loading">클럽 불러오는 중…</p>
              ) : matchedClubs.length === 0 ? (
                <p className="for-you-section__empty">
                  지금 취향과 맞는 새 클럽 추천이 없어요.
                </p>
              ) : (
                <ul className="for-you-list">
                  {matchedClubs.map((item) => (
                    <li key={item.club.id}>
                      <ForYouClubCard item={item} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}

        {emptyAll ? (
          <section className="for-you-empty for-you-empty--soft" aria-live="polite">
            <h2>아직은 조용해요</h2>
            <p>
              관심사는 있어요. 지금 피드에 겹치는 행사·방·클럽이 없을 뿐이에요.
              지도에서 새 방을 만들거나 클럽을 둘러보고, 관심사를 조금 더 열어
              보세요.
            </p>
            <div className="for-you-guest__actions">
              <Link href="/map" className="for-you-card__btn for-you-card__btn--map">
                지도로 가기
              </Link>
              <Link
                href="/clubs"
                className="for-you-card__btn for-you-card__btn--join"
              >
                클럽 둘러보기
              </Link>
              <Link
                href="/my"
                className="for-you-card__btn for-you-card__btn--join"
              >
                관심사 수정
              </Link>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
