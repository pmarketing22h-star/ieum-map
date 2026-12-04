"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  deleteRoomRequest,
  getHostToken,
} from "@/lib/rooms/client";
import type { Room } from "@/lib/rooms/types";
import { useIsRoomHost } from "@/lib/rooms/use-is-room-host";

interface RoomPreviewProps {
  room: Room;
  onClose: () => void;
  onDeleted?: (roomId: string) => void;
  /** Same-tab creator hint when localStorage read would otherwise lag. */
  assumeHost?: boolean;
}

export function RoomPreview({
  room,
  onClose,
  onDeleted,
  assumeHost = false,
}: RoomPreviewProps) {
  const coverUrl = room.coverUrl?.trim() || null;
  const isHost = useIsRoomHost(room.id, assumeHost);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset confirm UI when switching pins without unmounting the preview shell.
  useEffect(() => {
    setConfirming(false);
    setDeleting(false);
    setError(null);
  }, [room.id]);

  async function handleDelete() {
    const token = getHostToken(room.id);
    if (!token) {
      setError("이 기기에서 방장 토큰을 찾을 수 없습니다.");
      setConfirming(false);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await deleteRoomRequest(room.id, token);
      onDeleted?.(room.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "방 삭제에 실패했습니다.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <aside
      className="room-preview"
      role="dialog"
      aria-label={`${room.name} 미리보기`}
    >
      <div className="room-preview__cover" aria-hidden={!coverUrl}>
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote Storage + static demo covers
          <img
            className="room-preview__cover-img"
            src={coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="room-preview__wave" />
        )}
      </div>

      <button
        type="button"
        className="room-preview__close"
        onClick={onClose}
        aria-label="미리보기 닫기"
      >
        ✕
      </button>

      <div className="room-preview__body">
        <p className="room-preview__category">{room.category}</p>
        <h2 className="room-preview__name">{room.name}</h2>
        <p className="room-preview__topic">{room.topic}</p>
        <p className="room-preview__intro">{room.intro}</p>

        <div className="room-preview__meta">
          <span className="room-preview__host">
            by <strong>{room.createdByNickname}</strong>
          </span>
        </div>

        {error ? <p className="room-preview__error">{error}</p> : null}

        <div className="room-preview__actions">
          <Link
            href={`/room/${room.id}`}
            scroll={false}
            className="room-preview__enter"
          >
            방 입장하기
          </Link>
          {isHost ? (
            confirming ? (
              <div className="room-preview__confirm">
                <p>정말 삭제할까요? 되돌릴 수 없습니다.</p>
                <button
                  type="button"
                  className="room-preview__delete room-preview__delete--danger"
                  onClick={() => {
                    void handleDelete();
                  }}
                  disabled={deleting}
                >
                  {deleting ? "삭제 중…" : "삭제 확정"}
                </button>
                <button
                  type="button"
                  className="room-preview__delete-cancel"
                  onClick={() => setConfirming(false)}
                  disabled={deleting}
                >
                  취소
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="room-preview__delete"
                onClick={() => setConfirming(true)}
              >
                방 삭제
              </button>
            )
          ) : null}
        </div>
      </div>
    </aside>
  );
}
