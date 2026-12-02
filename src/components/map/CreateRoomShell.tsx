"use client";

interface CreateRoomShellProps {
  open: boolean;
  onClose: () => void;
}

/** Phase-1 shell only — persistence lands in the next phase. */
export function CreateRoomShell({ open, onClose }: CreateRoomShellProps) {
  if (!open) return null;

  return (
    <div className="create-shell" role="dialog" aria-modal="true">
      <div className="create-shell__panel">
        <p className="create-shell__eyebrow">COMING NEXT</p>
        <h2 className="create-shell__title">방 만들기</h2>
        <p className="create-shell__body">
          이름·카테고리·소개·지도 위치를 고르는 생성 플로우는 다음 단계에서
          연결됩니다. 지금은 맵의 샘플 방을 둘러보세요.
        </p>
        <button type="button" className="create-shell__close" onClick={onClose}>
          맵으로 돌아가기
        </button>
      </div>
    </div>
  );
}
