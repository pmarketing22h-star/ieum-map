"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClubCoverArt } from "@/components/clubs/ClubCoverArt";
import { fetchClubsList } from "@/lib/clubs/browser-client";
import {
  clubRegionLabel,
  clubRoleLabel,
} from "@/lib/clubs/labels";
import type {
  ClubMineCard,
  ClubPendingJoinItem,
  ClubPublicCard,
} from "@/lib/clubs/types";

interface MyClubsPanelProps {
  onClose: () => void;
}

/**
 * Phase 8.6 — MY ROOM clubs panel.
 * Lists joined/hosted (role + status + counts) and own pending join requests.
 * Shortcuts to club detail + chat. No fake clubs.
 */
export function MyClubsPanel({ onClose }: MyClubsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<ClubMineCard[]>([]);
  const [pending, setPending] = useState<ClubPendingJoinItem[]>([]);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await fetchClubsList({
        mine: true,
        asMember: true,
        limit: 50,
      });
      if (cancelled) return;
      if (!result.ok) {
        setMemberships([]);
        setPending([]);
        setError(result.error);
        setLoading(false);
        return;
      }
      const clubs: ClubMineCard[] = [];
      for (const c of result.data.clubs) {
        const membership = (c as ClubMineCard).membership;
        if (membership && typeof membership.role === "string") {
          clubs.push({ ...(c as ClubPublicCard), membership });
        }
      }
      setMemberships(clubs);
      setPending(result.data.pending_requests);
      setError(null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }, []);

  const empty = !loading && !error && memberships.length === 0 && pending.length === 0;

  return (
    <div
      className="my-room-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-clubs-title"
    >
      <div className="my-room-panel__card my-room-panel__card--wide">
        <div className="my-clubs-panel">
          <header className="my-clubs-panel__header">
            <div>
              <h2 id="my-clubs-title" className="my-clubs-panel__title">
                내 클럽
              </h2>
              <p className="my-clubs-panel__sub">
                가입·호스트 클럽과 대기 중인 신청이에요.
              </p>
            </div>
            <button
              type="button"
              className="my-clubs-panel__close"
              onClick={onClose}
              aria-label="닫기"
            >
              ×
            </button>
          </header>

          {loading ? (
            <p className="my-clubs-panel__status" aria-live="polite">
              클럽 불러오는 중…
            </p>
          ) : null}

          {error ? (
            <div className="my-clubs-panel__error" role="alert">
              <p>{error}</p>
              <button
                type="button"
                className="my-clubs-panel__retry"
                onClick={retry}
              >
                다시 시도
              </button>
            </div>
          ) : null}

          {empty ? (
            <div className="my-clubs-panel__empty">
              <p>아직 가입한 클럽이 없어요.</p>
              <p className="my-clubs-panel__empty-hint">
                취향이 맞는 클럽을 찾거나, 직접 만들어 보세요.
              </p>
              <div className="my-clubs-panel__empty-actions">
                <Link href="/clubs" className="for-you-card__btn for-you-card__btn--join">
                  클럽 둘러보기
                </Link>
                <Link href="/for-you" className="for-you-card__btn for-you-card__btn--map">
                  FOR YOU 추천
                </Link>
              </div>
            </div>
          ) : null}

          {!loading && !error && pending.length > 0 ? (
            <section aria-labelledby="my-clubs-pending-title">
              <h3 id="my-clubs-pending-title" className="my-clubs-panel__section">
                가입 대기 ({pending.length})
              </h3>
              <ul className="my-clubs-list">
                {pending.map((item) => {
                  const cover =
                    item.club.cover_interest_slug?.trim() ||
                    item.club.interest_tags[0] ||
                    "social";
                  return (
                    <li key={item.request.id} className="my-clubs-row">
                      <div className="my-clubs-row__media" aria-hidden>
                        <ClubCoverArt
                          slug={cover}
                          title=""
                          className="my-clubs-row__cover"
                        />
                      </div>
                      <div className="my-clubs-row__body">
                        <p className="my-clubs-row__meta">
                          <span className="my-clubs-row__badge my-clubs-row__badge--pending">
                            승인 대기
                          </span>
                          <span>
                            {item.club.member_count}/{item.club.capacity}명
                          </span>
                        </p>
                        <h4 className="my-clubs-row__name">{item.club.name}</h4>
                        <p className="my-clubs-row__detail">
                          {clubRegionLabel(item.club.region_sido)}
                        </p>
                        <div className="my-clubs-row__actions">
                          <Link
                            href={`/clubs/${item.club.id}`}
                            className="my-clubs-row__btn"
                          >
                            자세히
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {!loading && !error && memberships.length > 0 ? (
            <section aria-labelledby="my-clubs-joined-title">
              <h3 id="my-clubs-joined-title" className="my-clubs-panel__section">
                가입·호스트 ({memberships.length})
              </h3>
              <ul className="my-clubs-list">
                {memberships.map((club) => {
                  const cover =
                    club.cover_interest_slug?.trim() ||
                    club.interest_tags[0] ||
                    "social";
                  const ended = club.status === "ended";
                  const role = clubRoleLabel(club.membership.role);
                  return (
                    <li
                      key={club.id}
                      className={
                        "my-clubs-row" + (ended ? " my-clubs-row--ended" : "")
                      }
                    >
                      <div className="my-clubs-row__media" aria-hidden>
                        <ClubCoverArt
                          slug={cover}
                          title=""
                          className="my-clubs-row__cover"
                        />
                      </div>
                      <div className="my-clubs-row__body">
                        <p className="my-clubs-row__meta">
                          <span
                            className={
                              "my-clubs-row__badge" +
                              (club.membership.role === "host"
                                ? " my-clubs-row__badge--host"
                                : club.membership.role === "admin"
                                  ? " my-clubs-row__badge--admin"
                                  : " my-clubs-row__badge--member")
                            }
                          >
                            {role}
                          </span>
                          {ended ? (
                            <span className="my-clubs-row__badge my-clubs-row__badge--ended">
                              종료
                            </span>
                          ) : (
                            <span className="my-clubs-row__badge my-clubs-row__badge--active">
                              진행
                            </span>
                          )}
                          <span>
                            {club.member_count}/{club.capacity}명
                          </span>
                        </p>
                        <h4 className="my-clubs-row__name">{club.name}</h4>
                        <p className="my-clubs-row__detail">
                          {clubRegionLabel(club.region_sido)}
                        </p>
                        <div className="my-clubs-row__actions">
                          <Link
                            href={`/clubs/${club.id}`}
                            className="my-clubs-row__btn"
                          >
                            자세히
                          </Link>
                          {!ended ? (
                            <Link
                              href={`/clubs/${club.id}#club-chat`}
                              className="my-clubs-row__btn my-clubs-row__btn--chat"
                            >
                              채팅
                            </Link>
                          ) : (
                            <Link
                              href={`/clubs/${club.id}#club-chat`}
                              className="my-clubs-row__btn my-clubs-row__btn--chat"
                            >
                              기록
                            </Link>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {!empty ? (
            <p className="my-clubs-panel__note">
              <Link href="/clubs">클럽 허브</Link>에서 더 찾아볼 수 있어요.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
