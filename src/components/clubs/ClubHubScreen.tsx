"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IeumAppNav } from "@/components/nav/IeumAppNav";
import { ClubCard } from "@/components/clubs/ClubCard";
import { ClubCreateForm } from "@/components/clubs/ClubCreateForm";
import { ClubLoginGuidance } from "@/components/clubs/ClubLoginGuidance";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import { useAuth } from "@/lib/auth/use-auth";
import {
  fetchClubsList,
  type ClubListTab,
} from "@/lib/clubs/browser-client";
import { CLUB_JOIN_MODE_LABELS, CLUB_REGION_OPTIONS } from "@/lib/clubs/labels";
import type { ClubJoinMode } from "@/lib/clubs/regions";
import type { ClubPublicCard } from "@/lib/clubs/types";
import { hasInterestMatch, matchInterests } from "@/lib/matching";

const TABS: { id: ClubListTab; label: string; needsMember?: boolean }[] = [
  { id: "all", label: "전체" },
  { id: "taste", label: "내 취향", needsMember: true },
  { id: "nearby", label: "내 주변" },
  { id: "mine", label: "가입한 클럽", needsMember: true },
];

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

/**
 * Phase 8.3 — CLUB hub: hero + search/filters + tabs + cards + create.
 * Real Preview DB via 8.2 APIs only — never invent fake clubs.
 */
export function ClubHubScreen() {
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

  const [tab, setTab] = useState<ClubListTab>("all");
  const [q, setQ] = useState("");
  const [qDraft, setQDraft] = useState("");
  const [regionFilter, setRegionFilter] = useState<string>("");
  const [nearbyRegion, setNearbyRegion] = useState<string>("seoul");
  const [interestFilter, setInterestFilter] = useState<string>("");
  const [joinModeFilter, setJoinModeFilter] = useState<string>("");
  const [clubs, setClubs] = useState<ClubPublicCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginIntent, setLoginIntent] = useState<
    "create" | "join" | "taste" | "mine"
  >("join");
  const [joinNotice, setJoinNotice] = useState<string | null>(null);

  const sessionResolved =
    ready && (!configured || !user || !userId || profileReady);
  const isMember = Boolean(
    configured && user && userId && profileReady && profile?.onboardingCompleted,
  );
  const isGuest = sessionResolved && !isMember;

  const refresh = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      // Guest-gated tabs: honest empty + login CTA in render (no fake clubs).
      if (
        sessionResolved &&
        isGuest &&
        (tab === "taste" || tab === "mine")
      ) {
        if (cancelled) return;
        setClubs([]);
        setError(null);
        setLoading(false);
        return;
      }

      // Wait for auth / interests before member fetches.
      if (!sessionResolved) return;
      if (tab === "taste" && isMember && !interestsReady) return;

      setLoading(true);
      setError(null);

      const regionForQuery =
        tab === "nearby"
          ? nearbyRegion || "seoul"
          : regionFilter || null;
      const joinMode =
        joinModeFilter === "open" || joinModeFilter === "approval"
          ? (joinModeFilter as ClubJoinMode)
          : null;

      const base = {
        q: q || null,
        region_sido: regionForQuery,
        join_mode: joinMode,
        mine: tab === "mine",
        asMember: isMember,
        limit: 20 as const,
      };

      let list: ClubPublicCard[] = [];

      if (tab === "taste") {
        const slugs = [...new Set(ownInterestSlugs ?? [])].slice(0, 6);
        if (slugs.length === 0) {
          list = [];
        } else {
          const results = await Promise.all(
            slugs.map((tag) =>
              fetchClubsList({ ...base, tag, mine: false }),
            ),
          );
          if (cancelled) return;
          const failed = results.find((r) => !r.ok);
          if (failed && !failed.ok) {
            setClubs([]);
            setError(failed.error);
            setLoading(false);
            return;
          }
          const byId = new Map<string, ClubPublicCard>();
          for (const r of results) {
            if (!r.ok) continue;
            for (const club of r.data.clubs) {
              if (hasInterestMatch(ownInterestSlugs, club.interest_tags)) {
                byId.set(club.id, club);
              }
            }
          }
          list = [...byId.values()].sort((a, b) =>
            b.created_at.localeCompare(a.created_at),
          );
        }
      } else {
        const result = await fetchClubsList({
          ...base,
          tag: interestFilter || null,
        });
        if (cancelled) return;
        if (!result.ok) {
          setClubs([]);
          setError(result.error);
          setLoading(false);
          return;
        }
        list = result.data.clubs;
      }

      if (cancelled) return;
      setClubs(list);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    tab,
    q,
    regionFilter,
    nearbyRegion,
    interestFilter,
    joinModeFilter,
    reloadKey,
    sessionResolved,
    isGuest,
    isMember,
    interestsReady,
    ownInterestSlugs,
  ]);

  function openLogin(intent: typeof loginIntent) {
    setLoginIntent(intent);
    setLoginOpen(true);
  }

  function onTabClick(next: ClubListTab) {
    if ((next === "taste" || next === "mine") && isGuest) {
      openLogin(next);
      setTab(next);
      return;
    }
    setTab(next);
  }

  function onCreateClick() {
    if (isGuest || !isMember) {
      openLogin("create");
      return;
    }
    setCreateOpen(true);
  }

  function onJoinIntent() {
    if (isGuest || !isMember) {
      openLogin("join");
      return;
    }
    setJoinNotice("클럽 상세·가입은 곧 열려요. 지금은 목록과 만들기를 이용해 주세요.");
  }

  const emptyCopy = useMemo(() => {
    if (tab === "mine") {
      return {
        title: "아직 가입한 클럽이 없어요",
        body: "마음에 드는 클럽을 찾아 보거나, 직접 만들어 보세요.",
      };
    }
    if (tab === "taste") {
      if ((ownInterestSlugs?.length ?? 0) === 0) {
        return {
          title: "관심사가 아직 없어요",
          body: "MY ROOM에서 관심사를 고르면 맞는 클럽을 보여 줄게요.",
        };
      }
      return {
        title: "내 취향과 맞는 클럽이 아직 없어요",
        body: "필터를 바꾸거나 새 클럽을 만들어 보세요. 가짜 클럽은 만들지 않아요.",
      };
    }
    if (tab === "nearby") {
      return {
        title: "이 지역에 열린 클럽이 없어요",
        body: "다른 지역을 고르거나 전체를 둘러봐 주세요.",
      };
    }
    if (q || interestFilter || regionFilter || joinModeFilter) {
      return {
        title: "조건에 맞는 클럽이 없어요",
        body: "검색어나 필터를 조금 바꿔 볼까요?",
      };
    }
    return {
      title: "아직 열린 클럽이 없어요",
      body: "첫 클럽을 만들어 취향이 맞는 인연을 시작해 보세요.",
    };
  }, [tab, ownInterestSlugs, q, interestFilter, regionFilter, joinModeFilter]);

  return (
    <div className="ieum-clubs">
      <div className="ieum-clubs__atmosphere" aria-hidden />
      <IeumAppNav active="club" variant="page" />

      <main className="ieum-clubs__main">
        <header className="ieum-clubs__hero">
          <div className="ieum-clubs__hero-art">
            {/* eslint-disable-next-line @next/next/no-img-element -- original pixel SVG */}
            <img
              src="/brand/clubs-hero-clubhouse.svg"
              alt="픽셀로 그린 이음 클럽하우스"
              width={640}
              height={220}
            />
          </div>
          <p className="ieum-clubs__brand">CLUB</p>
          <h1 className="ieum-clubs__slogan">
            같은 취향, 오래 이어지는 우리.
          </h1>
          <p className="ieum-clubs__sub">
            취향으로 모이고, 오래 이어지는 커뮤니티.
          </p>
          <div className="ieum-clubs__hero-actions">
            <button
              type="button"
              className="ieum-clubs__create-btn"
              onClick={onCreateClick}
            >
              클럽 만들기
            </button>
            {isGuest ? (
              <p className="ieum-clubs__guest-note">
                게스트도 목록은 볼 수 있어요. 만들기·가입은 로그인 후예요.
              </p>
            ) : null}
          </div>
        </header>

        <section className="ieum-clubs__toolbar" aria-label="클럽 검색과 필터">
          <form
            className="ieum-clubs__search"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qDraft.trim().slice(0, 40));
            }}
          >
            <label className="ieum-clubs__search-label">
              <span className="visually-hidden">클럽 검색</span>
              <input
                value={qDraft}
                onChange={(e) => setQDraft(e.target.value)}
                maxLength={40}
                placeholder="이름·소개로 검색"
                enterKeyHint="search"
              />
            </label>
            <button type="submit" className="ieum-clubs__search-btn">
              검색
            </button>
          </form>

          <div className="ieum-clubs__filters">
            <label>
              <span>관심사</span>
              <select
                value={interestFilter}
                onChange={(e) => setInterestFilter(e.target.value)}
                disabled={tab === "taste"}
              >
                <option value="">전체</option>
                {INTEREST_CATALOG.map((tag) => (
                  <option key={tag.slug} value={tag.slug}>
                    {tag.labelKo}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{tab === "nearby" ? "내 주변 지역" : "지역"}</span>
              <select
                value={tab === "nearby" ? nearbyRegion : regionFilter}
                onChange={(e) => {
                  if (tab === "nearby") setNearbyRegion(e.target.value);
                  else setRegionFilter(e.target.value);
                }}
              >
                {tab === "nearby" ? null : <option value="">전체</option>}
                {CLUB_REGION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>가입 방식</span>
              <select
                value={joinModeFilter}
                onChange={(e) => setJoinModeFilter(e.target.value)}
              >
                <option value="">전체</option>
                {(Object.keys(CLUB_JOIN_MODE_LABELS) as ClubJoinMode[]).map(
                  (mode) => (
                    <option key={mode} value={mode}>
                      {CLUB_JOIN_MODE_LABELS[mode]}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
        </section>

        <div
          className="ieum-clubs__tabs"
          role="tablist"
          aria-label="클럽 목록 탭"
        >
          {TABS.map((item) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={
                  selected
                    ? "ieum-clubs__tab is-active"
                    : "ieum-clubs__tab"
                }
                onClick={() => onTabClick(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {joinNotice ? (
          <p className="ieum-clubs__notice" role="status">
            {joinNotice}{" "}
            <button
              type="button"
              className="ieum-clubs__notice-dismiss"
              onClick={() => setJoinNotice(null)}
            >
              닫기
            </button>
          </p>
        ) : null}

        {createOpen && isMember ? (
          <section className="ieum-clubs__create-panel" aria-label="클럽 만들기">
            <ClubCreateForm
              onCreated={() => {
                setCreateOpen(false);
                setTab("mine");
                refresh();
              }}
              onCancel={() => setCreateOpen(false)}
            />
          </section>
        ) : null}

        <section
          className="ieum-clubs__list-section"
          aria-live="polite"
          aria-busy={loading}
        >
          {!sessionResolved || loading ? (
            <div className="ieum-clubs__state ieum-clubs__state--loading">
              <p>클럽을 불러오는 중이에요…</p>
              <div className="auth-loading" aria-hidden>
                <span className="auth-loading__dot" />
                <span className="auth-loading__dot" />
                <span className="auth-loading__dot" />
              </div>
            </div>
          ) : error ? (
            <div className="ieum-clubs__state ieum-clubs__state--error" role="alert">
              <h2>목록을 불러오지 못했어요</h2>
              <p>{error}</p>
              <button type="button" className="ieum-clubs__retry" onClick={refresh}>
                다시 시도
              </button>
            </div>
          ) : isGuest && (tab === "taste" || tab === "mine") ? (
            <div className="ieum-clubs__state">
              <h2>
                {tab === "taste"
                  ? "내 취향 클럽은 로그인 후 열려요"
                  : "가입한 클럽은 로그인 후 열려요"}
              </h2>
              <p>게스트는 전체·내 주변 목록을 볼 수 있어요.</p>
              <button
                type="button"
                className="ieum-clubs__create-btn"
                onClick={() => openLogin(tab === "taste" ? "taste" : "mine")}
              >
                로그인 안내
              </button>
            </div>
          ) : clubs.length === 0 ? (
            <div className="ieum-clubs__state ieum-clubs__state--empty">
              <h2>{emptyCopy.title}</h2>
              <p>{emptyCopy.body}</p>
              {isMember ? (
                <button
                  type="button"
                  className="ieum-clubs__create-btn"
                  onClick={onCreateClick}
                >
                  클럽 만들기
                </button>
              ) : null}
            </div>
          ) : (
            <ul className="ieum-clubs__grid">
              {clubs.map((club) => {
                const match = matchInterests(ownInterestSlugs, club.interest_tags);
                return (
                  <li key={club.id}>
                    <ClubCard
                      club={club}
                      matchedTags={match.matchedTags}
                      onJoinIntent={onJoinIntent}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {isMember && interestsReady && (ownInterestSlugs?.length ?? 0) > 0 ? (
          <p className="ieum-clubs__taste-hint">
            내 관심사:{" "}
            {(ownInterestSlugs ?? [])
              .slice(0, 6)
              .map((s) => SLUG_LABEL.get(s) ?? s)
              .join(" · ")}
          </p>
        ) : null}
      </main>

      <ClubLoginGuidance
        open={loginOpen}
        intent={loginIntent}
        onClose={() => setLoginOpen(false)}
      />
    </div>
  );
}
