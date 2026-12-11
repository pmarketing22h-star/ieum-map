"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import {
  fetchClubMessages,
  sendClubChatMessage,
} from "@/lib/clubs/browser-client";
import { clubRoleLabel } from "@/lib/clubs/labels";
import type { ClubChatMessage } from "@/lib/clubs/types";
import { CHAT_RATE } from "@/lib/chat/rate-limit";
import { useVisualViewportOffset } from "@/lib/ui/use-visual-viewport-offset";

const POLL_BASE_MS = 5000;
const POLL_MAX_MS = 40_000;
const PAGE_LIMIT = 40;

interface ClubChatPanelProps {
  clubId: string;
  /** Viewer Auth UUID — account isolation + self bubbles. */
  viewerUserId: string | null;
  /** Club membership gate from detail; false → clear + stop. */
  isClubMember: boolean;
  /** Ended clubs stay readable but cannot send. */
  clubActive: boolean;
  /** Parent refresh when membership lost mid-poll (kick). */
  onAccessLost?: () => void;
}

function mergeById(
  existing: ClubChatMessage[],
  incoming: ClubChatMessage[],
  mode: "append-older" | "merge-newer",
): ClubChatMessage[] {
  const map = new Map<string, ClubChatMessage>();
  for (const m of existing) {
    if (m.id) map.set(m.id, m);
  }
  for (const m of incoming) {
    if (!m.id) continue;
    map.set(m.id, m);
  }
  const sorted = [...map.values()].sort((a, b) => {
    const ta = a.created_at || "";
    const tb = b.created_at || "";
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  if (mode === "merge-newer" && sorted.length > 200) {
    return sorted.slice(sorted.length - 200);
  }
  return sorted;
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(d);
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function isAccessDenied(code?: string): boolean {
  return (
    code === "club_not_member" ||
    code === "club_not_authenticated" ||
    code === "club_auth_invalid"
  );
}

/**
 * Phase 8.5.2 — Cozy Pixel club chat (poll-first).
 * Polls list_club_messages every 5s only while mounted + visible + member.
 */
export function ClubChatPanel({
  clubId,
  viewerUserId,
  isClubMember,
  clubActive,
  onAccessLost,
}: ClubChatPanelProps) {
  const [messages, setMessages] = useState<ClubChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  const [accessLost, setAccessLost] = useState(false);

  const logRef = useRef<HTMLDivElement>(null);
  const stickBottomRef = useRef(true);
  const onAccessLostRef = useRef(onAccessLost);
  useVisualViewportOffset();

  useEffect(() => {
    onAccessLostRef.current = onAccessLost;
  }, [onAccessLost]);

  const canUseChat = Boolean(isClubMember && viewerUserId) && !accessLost;

  // Poll loop — active only while member + logged in + visible.
  useEffect(() => {
    if (!isClubMember || !viewerUserId) {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pollMs = POLL_BASE_MS;
    let inFlight = false;

    const clearTimer = () => {
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const loseAccess = (code?: string) => {
      if (cancelled) return;
      setAccessLost(true);
      setMessages([]);
      setDraft("");
      setSendError(null);
      setLoadError(null);
      setHasOlder(true);
      setInitialLoading(false);
      clearTimer();
      if (code === "club_not_member") {
        onAccessLostRef.current?.();
      }
    };

    const fetchLatest = async (opts?: { initial?: boolean }) => {
      if (cancelled || inFlight) return;
      if (typeof document !== "undefined" && document.hidden && !opts?.initial) {
        return;
      }
      inFlight = true;
      try {
        const result = await fetchClubMessages(clubId, { limit: PAGE_LIMIT });
        if (cancelled) return;
        if (!result.ok) {
          if (isAccessDenied(result.code)) {
            loseAccess(result.code);
            return;
          }
          setLoadError(result.error);
          pollMs = Math.min(POLL_MAX_MS, Math.max(POLL_BASE_MS, pollMs * 2));
          return;
        }
        pollMs = POLL_BASE_MS;
        setLoadError(null);
        setAccessLost(false);
        const page = [...result.data.messages].reverse();
        setMessages((prev) =>
          opts?.initial ? page : mergeById(prev, page, "merge-newer"),
        );
        if (opts?.initial) {
          setHasOlder(result.data.messages.length >= result.data.limit);
        }
      } finally {
        inFlight = false;
        if (opts?.initial && !cancelled) setInitialLoading(false);
      }
    };

    const schedule = () => {
      clearTimer();
      if (cancelled) return;
      if (typeof document !== "undefined" && document.hidden) return;
      timer = setTimeout(() => {
        void (async () => {
          await fetchLatest();
          if (!cancelled) schedule();
        })();
      }, pollMs);
    };

    stickBottomRef.current = true;

    void (async () => {
      // Reset inside async so we do not sync-setState in the effect body.
      setAccessLost(false);
      setMessages([]);
      setDraft("");
      setSendError(null);
      setLoadError(null);
      setHasOlder(true);
      setInitialLoading(true);
      await fetchLatest({ initial: true });
      if (!cancelled) schedule();
    })();

    const onVisibility = () => {
      if (document.hidden) {
        clearTimer();
        return;
      }
      if (cancelled) return;
      pollMs = POLL_BASE_MS;
      void (async () => {
        await fetchLatest();
        if (!cancelled) schedule();
      })();
    };
    const onPageHide = () => {
      clearTimer();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [clubId, isClubMember, viewerUserId]);

  // Auto-scroll when pinned to bottom.
  useEffect(() => {
    const el = logRef.current;
    if (!el || !stickBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, initialLoading]);

  async function loadOlder() {
    if (loadingOlder || !hasOlder || messages.length === 0 || !canUseChat) {
      return;
    }
    const oldest = messages[0];
    if (!oldest) return;
    setLoadingOlder(true);
    setLoadError(null);
    const el = logRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const result = await fetchClubMessages(clubId, {
      beforeCreatedAt: oldest.created_at,
      beforeId: oldest.id,
      limit: PAGE_LIMIT,
    });
    setLoadingOlder(false);
    if (!result.ok) {
      if (isAccessDenied(result.code)) {
        setAccessLost(true);
        setMessages([]);
        if (result.code === "club_not_member") {
          onAccessLostRef.current?.();
        }
        return;
      }
      setLoadError(result.error);
      return;
    }
    const olderAsc = [...result.data.messages].reverse();
    setHasOlder(result.data.messages.length >= result.data.limit);
    stickBottomRef.current = false;
    setMessages((prev) => mergeById(prev, olderAsc, "append-older"));
    requestAnimationFrame(() => {
      const node = logRef.current;
      if (!node) return;
      node.scrollTop = node.scrollHeight - prevHeight;
    });
  }

  function onScroll() {
    const el = logRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickBottomRef.current = dist < 48;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending || !clubActive || !canUseChat || !viewerUserId) return;
    const value = draft.replace(/\s+/g, " ").trim();
    if (!value) {
      setSendError("메시지를 입력해 주세요.");
      return;
    }
    if (value.length > CHAT_RATE.maxLength) {
      setSendError(`메시지는 ${CHAT_RATE.maxLength}자까지 보낼 수 있어요.`);
      return;
    }
    setSending(true);
    setSendError(null);
    const result = await sendClubChatMessage(clubId, value);
    setSending(false);
    if (!result.ok) {
      if (isAccessDenied(result.code)) {
        setAccessLost(true);
        setMessages([]);
        if (result.code === "club_not_member") {
          onAccessLostRef.current?.();
        }
        return;
      }
      setSendError(result.error);
      return;
    }
    setDraft("");
    stickBottomRef.current = true;
    setMessages((prev) =>
      mergeById(prev, [result.data.message], "merge-newer"),
    );
  }

  if (!viewerUserId) {
    return (
      <div className="ieum-club-chat">
        <p className="ieum-club-detail__hint">
          로그인하고 클럽에 가입하면 멤버 채팅을 이용할 수 있어요.
        </p>
      </div>
    );
  }

  if (!isClubMember || accessLost) {
    return (
      <div className="ieum-club-chat">
        <p className="ieum-club-detail__hint">
          멤버만 클럽 채팅을 볼 수 있어요. 가입 후 열려요.
        </p>
      </div>
    );
  }

  let lastDay = "";

  return (
    <div className="ieum-club-chat">
      <div
        className="ieum-club-chat__log"
        ref={logRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {hasOlder && messages.length > 0 ? (
          <div className="ieum-club-chat__older">
            <button
              type="button"
              className="ieum-club-detail__secondary-btn"
              onClick={() => void loadOlder()}
              disabled={loadingOlder || initialLoading}
            >
              {loadingOlder ? "불러오는 중…" : "이전 메시지"}
            </button>
          </div>
        ) : null}

        {initialLoading ? (
          <p className="ieum-club-chat__empty">채팅을 불러오는 중이에요…</p>
        ) : messages.length === 0 ? (
          <p className="ieum-club-chat__empty">
            아직 메시지가 없어요. 첫 인사를 남겨 보세요.
          </p>
        ) : (
          messages.map((message) => {
            const day = dayKey(message.created_at);
            const showDay = day && day !== lastDay;
            if (showDay) lastDay = day;
            const isSelf =
              Boolean(viewerUserId) &&
              message.sender_user_id === viewerUserId;
            const role =
              message.role === "host" || message.role === "admin"
                ? message.role
                : null;
            return (
              <div key={message.id}>
                {showDay ? (
                  <p className="ieum-club-chat__day">
                    {formatDayLabel(message.created_at)}
                  </p>
                ) : null}
                <div
                  className={`ieum-club-chat__row${
                    isSelf ? " ieum-club-chat__row--self" : ""
                  }`}
                >
                  <PixelAvatar
                    config={message.avatar}
                    size="xs"
                    className="ieum-club-chat__avatar"
                    title={message.nickname}
                  />
                  <div
                    className={`ieum-club-chat__bubble${
                      isSelf ? " ieum-club-chat__bubble--self" : ""
                    }`}
                  >
                    <div className="ieum-club-chat__meta">
                      <strong>{message.nickname}</strong>
                      {role ? (
                        <span
                          className={`ieum-club-chat__badge ieum-club-chat__badge--${role}`}
                        >
                          {clubRoleLabel(role)}
                        </span>
                      ) : null}
                      <time dateTime={message.created_at}>
                        {formatTime(message.created_at)}
                      </time>
                    </div>
                    <span className="ieum-club-chat__body">{message.body}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {loadError ? (
        <p className="ieum-club-chat__error" role="status">
          {loadError}
        </p>
      ) : null}

      {!clubActive ? (
        <p className="ieum-club-chat__readonly" role="status">
          종료된 클럽이에요. 채팅은 읽기만 가능해요.
        </p>
      ) : (
        <form className="ieum-club-chat__form" onSubmit={handleSubmit}>
          <input
            type="text"
            value={draft}
            maxLength={CHAT_RATE.maxLength}
            placeholder="메시지 입력 (160자)"
            onChange={(event) => {
              setDraft(event.target.value.slice(0, CHAT_RATE.maxLength));
              if (sendError) setSendError(null);
            }}
            aria-label="클럽 채팅 메시지"
            enterKeyHint="send"
            autoComplete="off"
            disabled={sending}
          />
          <button type="submit" disabled={sending || !draft.trim()}>
            보내기
          </button>
        </form>
      )}

      {sendError ? (
        <p className="ieum-club-chat__error" role="alert">
          {sendError}
        </p>
      ) : null}
    </div>
  );
}
