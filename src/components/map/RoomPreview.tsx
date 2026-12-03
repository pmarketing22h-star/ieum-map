"use client";

import Link from "next/link";
import type { Room } from "@/lib/rooms/types";

interface RoomPreviewProps {
  room: Room;
  onClose: () => void;
}

export function RoomPreview({ room, onClose }: RoomPreviewProps) {
  return (
    <aside
      className="room-preview"
      role="dialog"
      aria-label={`${room.name} 미리보기`}
    >
      <div className="room-preview__wave" aria-hidden />
      <button
        type="button"
        className="room-preview__close"
        onClick={onClose}
        aria-label="미리보기 닫기"
      >
        ✕
      </button>

      <p className="room-preview__category">{room.category}</p>
      <h2 className="room-preview__name">{room.name}</h2>
      <p className="room-preview__topic">{room.topic}</p>
      <p className="room-preview__intro">{room.intro}</p>

      <div className="room-preview__meta">
        <span className="room-preview__pixel" aria-hidden>
          ▦
        </span>
        <span>
          접속 중 <strong>{room.occupantCount}</strong>명
        </span>
        <span className="room-preview__dot" aria-hidden>
          ·
        </span>
        <span>by {room.createdByNickname}</span>
      </div>

      <Link
        href={`/room/${room.id}`}
        scroll={false}
        className="room-preview__enter"
      >
        방 입장하기
      </Link>
    </aside>
  );
}
