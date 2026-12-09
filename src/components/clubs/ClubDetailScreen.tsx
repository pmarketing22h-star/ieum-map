"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { ClubChatPanel } from "@/components/clubs/ClubChatPanel";
import { ClubConfirmModal } from "@/components/clubs/ClubConfirmModal";
import { ClubCoverArt } from "@/components/clubs/ClubCoverArt";
import { ClubLoginGuidance } from "@/components/clubs/ClubLoginGuidance";
import {
  ClubMemberRow,
  type ClubMemberAction,
} from "@/components/clubs/ClubMemberRow";
import { IeumAppNav } from "@/components/nav/IeumAppNav";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import { APP_PATHS } from "@/lib/auth/app-paths";
import { useAuth } from "@/lib/auth/use-auth";
import {
  cancelClubJoinRequest,
  delegateClubHost,
  endClub,
  fetchClubDetail,
  joinClub,
  kickClubMember,
  leaveClub,
  resolveClubJoinRequest,
  setClubAdmin,
  type ClubDetailPayload,
} from "@/lib/clubs/browser-client";
import {
  clubJoinModeLabel,
  clubRegionLabel,
  clubRoleLabel,
} from "@/lib/clubs/labels";
import type { ClubMemberView } from "@/lib/clubs/types";

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

type ConfirmKind =
  | { kind: "leave" }
  | { kind: "end" }
  | { kind: "kick"; member: ClubMemberView }
  | { kind: "make_admin"; member: ClubMemberView }
  | { kind: "unset_admin"; member: ClubMemberView }
  | { kind: "delegate"; member: ClubMemberView }
  | { kind: "approve"; requestId: string; nickname: string }
  | { kind: "reject"; requestId: string; nickname: string };

interface ClubDetailScreenProps {
  clubId: string;
}

/**
 * Phase 8.4/8.5.2 — club hideout detail + join/manage + poll-first chat.
 * Permissions enforced server-side; UI only gates menus.
 */
export function ClubDetailScreen({ clubId }: ClubDetailScreenProps) {
  const router = useRouter();
  const {
    ready,
    configured,
    user,
    userId,
    profile,
    profileReady,
  } = useAuth();

  const [payload, setPayload] = useState<ClubDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [joinMessage, setJoinMessage] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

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
    if (!sessionResolved) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      const result = await fetchClubDetail(clubId, { asMember: isMember });
      if (cancelled) return;
      if (!result.ok) {
        setPayload(null);
        setError(result.error);
        setLoading(false);
        return;
      }
      setPayload(result.data);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [clubId, sessionResolved, isMember, reloadKey]);

  const club = payload?.club ?? null;
  const membership = payload?.membership ?? null;
  const joinRequest = payload?.join_request ?? null;
  const pendingRequests = payload?.pending_requests ?? [];
  const members = payload?.members ?? [];
  const clubActive = club?.status === "active";
  const viewerRole = membership?.role ?? null;
  const isHost = viewerRole === "host";
  const isAdmin = viewerRole === "admin";
  const isClubMember = Boolean(membership);
  const pendingOwn =
    joinRequest?.status === "pending" ? joinRequest : null;

  const region = useMemo(() => {
    if (!club) return "";
    return [
      clubRegionLabel(club.region_sido),
      club.region_sigungu?.trim() || null,
    ]
      .filter(Boolean)
      .join(" · ");
  }, [club]);

  const coverSlug =
    club?.cover_interest_slug?.trim() ||
    club?.interest_tags[0] ||
    "social";

  async function runAction(
    fn: () => Promise<{ ok: true } | { ok: false; error: string }>,
    opts?: { redirectHub?: boolean },
  ) {
    setBusy(true);
    setActionError(null);
    setConfirmError(null);
    try {
      const result = await fn();
      if (!result.ok) {
        if (confirm) setConfirmError(result.error);
        else setActionError(result.error);
        return false;
      }
      setConfirm(null);
      if (opts?.redirectHub) {
        router.push(APP_PATHS.club);
        return true;
      }
      refresh();
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function onJoin() {
    if (isGuest || !isMember) {
      setLoginOpen(true);
      return;
    }
    if (!club || !clubActive) return;
    await runAction(async () => {
      const result = await joinClub(
        club.id,
        club.join_mode === "approval" ? joinMessage : null,
      );
      if (!result.ok) return result;
      setJoinMessage("");
      return { ok: true as const };
    });
  }

  async function onCancelRequest() {
    if (!club || !pendingOwn) return;
    await runAction(async () => {
      const result = await cancelClubJoinRequest(club.id, pendingOwn.id);
      if (!result.ok) return result;
      return { ok: true as const };
    });
  }

  async function onConfirmAction() {
    if (!confirm || !club) return;
    switch (confirm.kind) {
      case "leave":
        await runAction(
          async () => {
            const result = await leaveClub(club.id);
            if (!result.ok) return result;
            return { ok: true as const };
          },
          { redirectHub: true },
        );
        break;
      case "end":
        await runAction(
          async () => {
            const result = await endClub(club.id);
            if (!result.ok) return result;
            return { ok: true as const };
          },
          { redirectHub: true },
        );
        break;
      case "kick":
        await runAction(async () => {
          const result = await kickClubMember(club.id, confirm.member.user_id);
          if (!result.ok) return result;
          return { ok: true as const };
        });
        break;
      case "make_admin":
        await runAction(async () => {
          const result = await setClubAdmin(
            club.id,
            confirm.member.user_id,
            true,
          );
          if (!result.ok) return result;
          return { ok: true as const };
        });
        break;
      case "unset_admin":
        await runAction(async () => {
          const result = await setClubAdmin(
            club.id,
            confirm.member.user_id,
            false,
          );
          if (!result.ok) return result;
          return { ok: true as const };
        });
        break;
      case "delegate":
        await runAction(async () => {
          const result = await delegateClubHost(
            club.id,
            confirm.member.user_id,
          );
          if (!result.ok) return result;
          return { ok: true as const };
        });
        break;
      case "approve":
      case "reject":
        await runAction(async () => {
          const result = await resolveClubJoinRequest(
            club.id,
            confirm.requestId,
            confirm.kind === "approve",
          );
          if (!result.ok) return result;
          return { ok: true as const };
        });
        break;
    }
  }

  function onMemberAction(action: ClubMemberAction, member: ClubMemberView) {
    setConfirmError(null);
    if (action === "kick") setConfirm({ kind: "kick", member });
    else if (action === "make_admin") setConfirm({ kind: "make_admin", member });
    else if (action === "unset_admin")
      setConfirm({ kind: "unset_admin", member });
    else if (action === "delegate") setConfirm({ kind: "delegate", member });
  }

  const confirmCopy = useMemo(() => {
    if (!confirm) return null;
    switch (confirm.kind) {
      case "leave":
        return {
          title: "클럽에서 나갈까요?",
          body: "나가면 멤버 목록과 채팅에서 빠져요. 다시 가입할 수 있어요.",
          confirmLabel: "나가기",
          danger: true,
        };
      case "end":
        return {
          title: "클럽을 종료할까요?",
          body: "종료하면 더 이상 가입할 수 없고, 멤버 활동이 멈춥니다.",
          confirmLabel: "클럽 종료",
          danger: true,
        };
      case "kick":
        return {
          title: `${confirm.member.nickname}님을 내보낼까요?`,
          body: "내보내면 멤버에서 제외돼요. 다시 가입할 수 있어요.",
          confirmLabel: "내보내기",
          danger: true,
        };
      case "make_admin":
        return {
          title: `${confirm.member.nickname}님을 관리자로 지정할까요?`,
          body: "관리자는 가입 승인·멤버 내보내기를 도울 수 있어요. 최대 2명.",
          confirmLabel: "관리자 지정",
        };
      case "unset_admin":
        return {
          title: `${confirm.member.nickname}님 관리자를 해제할까요?`,
          body: "일반 멤버로 돌아가요.",
          confirmLabel: "관리자 해제",
        };
      case "delegate":
        return {
          title: `${confirm.member.nickname}님에게 호스트를 위임할까요?`,
          body: "위임하면 내가 멤버가 되고, 상대가 호스트가 됩니다.",
          confirmLabel: "호스트 위임",
          danger: true,
        };
      case "approve":
        return {
          title: `${confirm.nickname}님 가입을 승인할까요?`,
          body: "승인하면 바로 멤버가 됩니다. 정원·가입 상한은 서버에서 확인해요.",
          confirmLabel: "승인",
        };
      case "reject":
        return {
          title: `${confirm.nickname}님 가입을 거절할까요?`,
          body: "거절 후 24시간 동안은 다시 신청할 수 없어요.",
          confirmLabel: "거절",
          danger: true,
        };
    }
  }, [confirm]);

  return (
    <div className="ieum-clubs ieum-club-detail">
      <div className="ieum-clubs__atmosphere" aria-hidden />
      <IeumAppNav active="club" variant="page" />

      <main className="ieum-clubs__main ieum-club-detail__main">
        <p className="ieum-club-detail__back">
          <Link href={APP_PATHS.club} className="ieum-club-detail__back-link">
            ← 클럽 목록
          </Link>
        </p>

        {!sessionResolved || loading ? (
          <div className="ieum-clubs__state ieum-clubs__state--loading">
            <p>클럽을 불러오는 중이에요…</p>
            <div className="auth-loading" aria-hidden>
              <span className="auth-loading__dot" />
              <span className="auth-loading__dot" />
              <span className="auth-loading__dot" />
            </div>
          </div>
        ) : error || !club ? (
          <div className="ieum-clubs__state ieum-clubs__state--error" role="alert">
            <h2>클럽을 불러오지 못했어요</h2>
            <p>{error || "클럽을 찾을 수 없어요."}</p>
            <button type="button" className="ieum-clubs__retry" onClick={refresh}>
              다시 시도
            </button>
          </div>
        ) : (
          <>
            <header className="ieum-club-detail__hideout">
              <div className="ieum-club-detail__hideout-art" aria-hidden={false}>
                <ClubCoverArt
                  slug={coverSlug}
                  title={`${club.name} 아지트`}
                  className="ieum-club-detail__cover"
                />
              </div>
              <div className="ieum-club-detail__hideout-body">
                <p className="ieum-clubs__brand">HIDEOUT</p>
                <div className="ieum-club-detail__title-row">
                  <h1 className="ieum-club-detail__name">{club.name}</h1>
                  <span
                    className={
                      club.join_mode === "open"
                        ? "ieum-club-card__mode ieum-club-card__mode--open"
                        : "ieum-club-card__mode ieum-club-card__mode--approval"
                    }
                  >
                    {clubJoinModeLabel(club.join_mode)}
                  </span>
                </div>
                {!clubActive ? (
                  <p className="ieum-club-detail__ended" role="status">
                    종료된 클럽이에요.
                  </p>
                ) : null}
                <p className="ieum-club-detail__intro">{club.intro}</p>
                <p className="ieum-club-detail__meta">
                  <span>{region}</span>
                  <span aria-hidden>·</span>
                  <span>
                    {club.member_count}/{club.capacity}명
                  </span>
                  {membership ? (
                    <>
                      <span aria-hidden>·</span>
                      <span>내 역할 {clubRoleLabel(membership.role)}</span>
                    </>
                  ) : null}
                </p>
                {club.interest_tags.length > 0 ? (
                  <ul className="ieum-club-card__tags" aria-label="관심사">
                    {club.interest_tags.map((slug) => (
                      <li key={slug} className="ieum-club-card__tag">
                        {SLUG_LABEL.get(slug) ?? slug}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </header>

            {actionError ? (
              <p className="ieum-club-detail__banner" role="alert">
                {actionError}
              </p>
            ) : null}

            <section
              className="ieum-club-detail__panel ieum-club-detail__actions"
              aria-label="클럽 활동"
            >
              {isClubMember ? (
                <div className="ieum-club-detail__action-row">
                  <p className="ieum-club-detail__hint">
                    {clubActive
                      ? "멤버로 함께하고 있어요."
                      : "종료된 클럽이에요. 멤버에서 나갈 수 있어요."}
                  </p>
                  {clubActive && isHost ? (
                    <button
                      type="button"
                      className="ieum-club-detail__danger-btn"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirm({ kind: "end" });
                      }}
                      disabled={busy}
                    >
                      클럽 종료
                    </button>
                  ) : !isHost || !clubActive ? (
                    <button
                      type="button"
                      className="ieum-club-detail__secondary-btn"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirm({ kind: "leave" });
                      }}
                      disabled={busy}
                    >
                      나가기
                    </button>
                  ) : null}
                </div>
              ) : !clubActive ? (
                <p className="ieum-club-detail__hint">
                  종료된 클럽에서는 가입할 수 없어요.
                </p>
              ) : pendingOwn ? (
                <div className="ieum-club-detail__pending">
                  <p className="ieum-club-detail__hint">
                    가입 신청이 대기 중이에요.
                    {pendingOwn.message ? (
                      <>
                        {" "}
                        메시지: 「{pendingOwn.message}」
                      </>
                    ) : null}
                  </p>
                  <button
                    type="button"
                    className="ieum-club-detail__secondary-btn"
                    onClick={() => void onCancelRequest()}
                    disabled={busy}
                  >
                    신청 취소
                  </button>
                </div>
              ) : (
                <div className="ieum-club-detail__join">
                  {club.join_mode === "approval" && isMember ? (
                    <label className="ieum-club-detail__join-msg">
                      <span>가입 한마디 (선택)</span>
                      <input
                        value={joinMessage}
                        onChange={(e) =>
                          setJoinMessage(e.target.value.slice(0, 120))
                        }
                        maxLength={120}
                        placeholder="간단히 소개해 주세요"
                        disabled={busy}
                      />
                    </label>
                  ) : null}
                  <button
                    type="button"
                    className="ieum-clubs__create-btn"
                    onClick={() => void onJoin()}
                    disabled={busy}
                  >
                    {isGuest
                      ? "로그인 후 가입"
                      : club.join_mode === "approval"
                        ? "가입 신청"
                        : "바로 가입"}
                  </button>
                  {isGuest ? (
                    <p className="ieum-clubs__guest-note">
                      게스트는 소개만 볼 수 있어요. 멤버 목록은 가입 후 열려요.
                    </p>
                  ) : null}
                </div>
              )}
            </section>

            <section
              id="club-chat"
              className="ieum-club-detail__panel ieum-club-detail__chat"
              aria-label="클럽 채팅"
            >
              <h2 className="ieum-club-detail__section-title">클럽 채팅</h2>
              <ClubChatPanel
                key={`${club.id}:${userId ?? "guest"}:${isClubMember ? "1" : "0"}`}
                clubId={club.id}
                viewerUserId={userId}
                isClubMember={isClubMember}
                clubActive={clubActive}
                onAccessLost={refresh}
              />
            </section>

            {(isHost || isAdmin) && pendingRequests.length > 0 ? (
              <section
                className="ieum-club-detail__panel"
                aria-label="가입 신청"
              >
                <h2 className="ieum-club-detail__section-title">
                  대기 중인 신청 ({pendingRequests.length})
                </h2>
                <ul className="ieum-club-detail__requests">
                  {pendingRequests.map((req) => {
                    const nick = req.nickname?.trim() || "신청자";
                    return (
                      <li key={req.id} className="ieum-club-request">
                        <div className="ieum-club-request__who">
                          <PixelAvatar
                            config={req.avatar}
                            size="sm"
                            title={nick}
                          />
                          <div>
                            <p className="ieum-club-request__nick">{nick}</p>
                            {req.message ? (
                              <p className="ieum-club-request__msg">
                                {req.message}
                              </p>
                            ) : (
                              <p className="ieum-club-request__msg">
                                메시지 없음
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="ieum-club-request__actions">
                          <button
                            type="button"
                            className="ieum-club-detail__secondary-btn"
                            disabled={busy}
                            onClick={() => {
                              setConfirmError(null);
                              setConfirm({
                                kind: "approve",
                                requestId: req.id,
                                nickname: nick,
                              });
                            }}
                          >
                            승인
                          </button>
                          <button
                            type="button"
                            className="ieum-club-detail__danger-btn"
                            disabled={busy}
                            onClick={() => {
                              setConfirmError(null);
                              setConfirm({
                                kind: "reject",
                                requestId: req.id,
                                nickname: nick,
                              });
                            }}
                          >
                            거절
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            <section
              className="ieum-club-detail__panel"
              aria-label="멤버"
            >
              <h2 className="ieum-club-detail__section-title">
                멤버 {club.member_count}/{club.capacity}
              </h2>
              {isClubMember ? (
                members.length > 0 ? (
                  <ul className="ieum-club-detail__roster">
                    {members.map((m) => (
                      <ClubMemberRow
                        key={m.user_id}
                        member={m}
                        viewerRole={viewerRole}
                        viewerUserId={userId}
                        clubActive={clubActive}
                        onAction={onMemberAction}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="ieum-club-detail__hint">
                    멤버 목록을 불러오지 못했어요. 다시 시도해 주세요.
                  </p>
                )
              ) : (
                <p className="ieum-club-detail__hint">
                  멤버 닉네임·아바타는 가입한 회원만 볼 수 있어요. 지금은{" "}
                  {club.member_count}명이 함께하고 있어요.
                </p>
              )}
            </section>

            {isHost && clubActive ? (
              <p className="ieum-club-detail__host-note">
                호스트는 나가기 전에 다른 멤버에게 위임하거나 클럽을 종료해야
                해요.
              </p>
            ) : null}
          </>
        )}
      </main>

      <ClubLoginGuidance
        open={loginOpen}
        intent="join"
        onClose={() => setLoginOpen(false)}
      />

      {confirm && confirmCopy ? (
        <ClubConfirmModal
          open
          title={confirmCopy.title}
          body={confirmCopy.body}
          confirmLabel={confirmCopy.confirmLabel}
          danger={Boolean(confirmCopy.danger)}
          busy={busy}
          error={confirmError}
          onCancel={() => {
            if (!busy) {
              setConfirm(null);
              setConfirmError(null);
            }
          }}
          onConfirm={() => void onConfirmAction()}
        />
      ) : null}
    </div>
  );
}
