"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { chatTrustRank } from "@/lib/chat/chat-dedupe";
import type { ChatMessage, RoomSyncChannel } from "@/lib/realtime/types";
import { MAX_CHAT_LENGTH } from "@/lib/realtime/types";
import { useVisualViewportOffset } from "@/lib/ui/use-visual-viewport-offset";

export type ChatAvatarResolver = (message: ChatMessage) => PixelAvatarConfig | null;

type DockLine =
  | { kind: "chat"; message: ChatMessage }
  | { kind: "system"; id: string; text: string };

interface ChatDockProps {
  roomName: string;
  channel: RoomSyncChannel;
  selfSessionId: string;
  /** Resolve pixel avatar for a chat row (self / peers / profiles_public). */
  resolveAvatar?: ChatAvatarResolver;
}

/**
 * Phase 5.4.4 / 9.1 — cozy cream/sage chat bubbles + join/leave system lines.
 * Sticky composer + visualViewport offset so mobile keyboards don't cover send.
 */
export function ChatDock({
  roomName,
  channel,
  selfSessionId,
  resolveAvatar,
}: ChatDockProps) {
  const [lines, setLines] = useState<DockLine[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const peerNicks = useRef(new Map<string, string>());
  useVisualViewportOffset();

  useEffect(() => {
    peerNicks.current = new Map();
    setLines([]);
    return channel.subscribe((event) => {
      if (event.type === "snapshot") {
        const next: DockLine[] = event.messages.map((message) => ({
          kind: "chat",
          message,
        }));
        peerNicks.current = new Map(
          event.peers.map((p) => [p.sessionId, p.nickname?.trim() || "게스트"]),
        );
        setLines(next);
        return;
      }
      if (event.type === "chat") {
        setLines((prev) => {
          const idx = prev.findIndex(
            (line) =>
              line.kind === "chat" && line.message.id === event.message.id,
          );
          if (idx >= 0) {
            const existing = prev[idx];
            if (
              existing?.kind === "chat" &&
              chatTrustRank(event.message) > chatTrustRank(existing.message)
            ) {
              const next = prev.slice();
              next[idx] = { kind: "chat", message: event.message };
              return next;
            }
            return prev;
          }
          const row: DockLine = { kind: "chat", message: event.message };
          return [...prev, row].slice(-48);
        });
        return;
      }
      if (event.type === "peer_join") {
        const sid = event.peer.sessionId;
        if (sid === selfSessionId || peerNicks.current.has(sid)) return;
        const nick = event.peer.nickname?.trim() || "게스트";
        peerNicks.current.set(sid, nick);
        setLines((prev) =>
          [
            ...prev,
            {
              kind: "system" as const,
              id: `join-${sid}-${event.peer.updatedAt}`,
              text: `${nick} 님이 들어왔어요`,
            },
          ].slice(-48),
        );
        return;
      }
      if (event.type === "peer_leave") {
        const sid = event.sessionId;
        if (sid === selfSessionId || !peerNicks.current.has(sid)) return;
        const nick = peerNicks.current.get(sid) || "게스트";
        peerNicks.current.delete(sid);
        setLines((prev) =>
          [
            ...prev,
            {
              kind: "system" as const,
              id: `leave-${sid}-${Date.now()}`,
              text: `${nick} 님이 나갔어요`,
            },
          ].slice(-48),
        );
      }
    });
  }, [channel, selfSessionId]);

  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [lines]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const value = draft;
    setSending(true);
    setSendError(null);
    const result = await channel.publishChat(value);
    if (result.ok) {
      setDraft("");
    } else if (result.error) {
      setSendError(result.error);
    } else {
      setSendError("메시지를 보내지 못했습니다.");
    }
    setSending(false);
  }

  return (
    <footer className="chat-dock" aria-label="채팅">
      <div className="chat-dock__log" ref={logRef}>
        <p className="chat-dock__sys">
          #{roomName} · cozy chat · {channel.transport}
        </p>
        {lines.length === 0 ? (
          <p className="chat-dock__bubble chat-dock__bubble--dim">
            아직 메시지가 없어요. 첫 인사를 남겨 보세요.
          </p>
        ) : (
          lines.map((line) => {
            if (line.kind === "system") {
              return (
                <p key={line.id} className="chat-dock__system">
                  {line.text}
                </p>
              );
            }
            const message = line.message;
            const avatar =
              message.avatar ?? resolveAvatar?.(message) ?? null;
            const isSelf = message.sessionId === selfSessionId;
            return (
              <div
                key={message.id}
                className={`chat-dock__row${isSelf ? " chat-dock__row--self" : ""}`}
              >
                {avatar ? (
                  <PixelAvatar
                    config={avatar}
                    size="xs"
                    className="chat-dock__avatar"
                    title={message.nickname}
                  />
                ) : (
                  <span className="chat-dock__avatar-fallback" aria-hidden />
                )}
                <div
                  className={`chat-dock__bubble${isSelf ? " chat-dock__bubble--self" : ""}`}
                >
                  <div className="chat-dock__meta">
                    <strong>{message.nickname}</strong>
                    {message.displayTier === "member" ? (
                      <span
                        className="chat-dock__badge chat-dock__badge--member"
                        title="인증된 회원"
                      >
                        회원
                      </span>
                    ) : (
                      <span
                        className="chat-dock__badge chat-dock__badge--guest"
                        title="게스트 또는 미검증"
                      >
                        게스트
                      </span>
                    )}
                  </div>
                  <span>{message.body}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
      <form className="chat-dock__form" onSubmit={handleSubmit}>
        <input
          type="text"
          value={draft}
          maxLength={MAX_CHAT_LENGTH}
          placeholder="메시지 입력"
          onChange={(event) => {
            setDraft(event.target.value);
            if (sendError) setSendError(null);
          }}
          aria-label="채팅 메시지"
          enterKeyHint="send"
          autoComplete="off"
          // Phase 10.2 — ≥16px on mobile via CSS; keep inputMode for soft keyboard.
          inputMode="text"
        />
        <button type="submit" disabled={sending || !draft.trim()}>
          보내기
        </button>
      </form>
      {sendError ? (
        <p className="chat-dock__error" role="status">
          {sendError}
        </p>
      ) : null}
    </footer>
  );
}
