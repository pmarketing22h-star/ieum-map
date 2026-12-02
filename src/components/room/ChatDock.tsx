"use client";

interface ChatDockProps {
  roomName: string;
}

/** Visual shell only — realtime chat lands in a later phase. */
export function ChatDock({ roomName }: ChatDockProps) {
  return (
    <footer className="chat-dock" aria-label="채팅 (준비 중)">
      <div className="chat-dock__log">
        <p className="chat-dock__sys">
          #{roomName} · 채팅은 다음 단계에서 연결됩니다
        </p>
        <p className="chat-dock__bubble">mina: 오늘 룩 공유해요 ✨</p>
        <p className="chat-dock__bubble chat-dock__bubble--dim">
          jun: (스텁 메시지)
        </p>
      </div>
      <form
        className="chat-dock__form"
        onSubmit={(event) => event.preventDefault()}
      >
        <input
          type="text"
          placeholder="메시지 입력 (곧 지원)"
          disabled
          aria-disabled="true"
        />
        <button type="submit" disabled>
          보내기
        </button>
      </form>
    </footer>
  );
}
