"use client";

import Link from "next/link";
import type { Room } from "@/lib/rooms/types";

interface RoomPreviewProps {
  room: Room;
  onClose: () => void;
}

export function RoomPreview({ room, onClose }: RoomPreviewProps) {
  const coverUrl = room.coverUrl?.trim() || null;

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

        <Link
          href={`/room/${room.id}`}
          scroll={false}
          className="room-preview__enter"
        >
          방 입장하기
        </Link>
      </div>
    </aside>
  );
}
