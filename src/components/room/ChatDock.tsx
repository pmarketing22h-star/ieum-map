"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { ChatMessage, RoomSyncChannel } from "@/lib/realtime/types";
import { MAX_CHAT_LENGTH } from "@/lib/realtime/types";

export type ChatAvatarResolver = (message: ChatMessage) => PixelAvatarConfig | null;

interface ChatDockProps {
  roomName: string;
  channel: RoomSyncChannel;
  selfSessionId: string;
  /** Resolve pixel avatar for a chat row (self / peers / profiles_public). */
  resolveAvatar?: ChatAvatarResolver;
}

export function ChatDock({
  roomName,
  channel,
  selfSessionId,
  resolveAvatar,
}: ChatDockProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return channel.subscribe((event) => {
      if (event.type === "snapshot") {
        setMessages(event.messages.slice());
        return;
      }
      if (event.type === "chat") {
        setMessages((prev) => {
          if (prev.some((item) => item.id === event.message.id)) return prev;
          return [...prev, event.message].slice(-40);
        });
      }
    });
  }, [channel]);

  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    const value = draft;
    setSending(true);
    const ok = await channel.publishChat(value);
    if (ok) setDraft("");
    setSending(false);
  }

  return (
    <footer className="chat-dock" aria-label="채팅">
      <div className="chat-dock__log" ref={logRef}>
        <p className="chat-dock__sys">
          #{roomName} · LIVE CHAT · {channel.transport.toUpperCase()}
        </p>
        {messages.length === 0 ? (
          <p className="chat-dock__bubble chat-dock__bubble--dim">
            아직 메시지가 없어요. 첫 인사를 남겨 보세요.
          </p>
        ) : (
          messages.map((message) => {
            const avatar =
              message.avatar ??
              resolveAvatar?.(message) ??
              null;
            return (
              <p
                key={message.id}
                className={`chat-dock__bubble${
                  message.sessionId === selfSessionId
                    ? " chat-dock__bubble--self"
                    : ""
                }`}
              >
                {avatar ? (
                  <PixelAvatar
                    config={avatar}
                    size="xs"
                    className="chat-dock__avatar"
                    title={message.nickname}
                  />
                ) : null}
                <strong>{message.nickname}</strong>
                <span>{message.body}</span>
              </p>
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
          onChange={(event) => setDraft(event.target.value)}
          aria-label="채팅 메시지"
        />
        <button type="submit" disabled={sending || !draft.trim()}>
          보내기
        </button>
      </form>
    </footer>
  );
}
