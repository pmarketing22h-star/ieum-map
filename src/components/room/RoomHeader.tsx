"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import {
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
} from "@/lib/map/view-session";
import {
  clearHostToken,
  deleteRoomRequest,
  getHostToken,
} from "@/lib/rooms/client";
import type { Room } from "@/lib/rooms/types";
import { useIsRoomHost } from "@/lib/rooms/use-is-room-host";

interface RoomHeaderProps {
  room: Room;
  displayOccupants: number;
  nickname: string;
  avatar?: PixelAvatarConfig | null;
  transport?: "sse" | "supabase";
}

export function RoomHeader({
  room,
  displayOccupants,
  nickname,
  avatar,
  transport,
}: RoomHeaderProps) {
  const router = useRouter();
  const isHost = useIsRoomHost(room.id);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleLeave() {
    // Soft App Router nav — no full document reload / beforeunload prompt.
    router.push("/", { scroll: false });
  }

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
      clearHostToken(room.id);
      const session = readMapViewSession();
      if (session) {
        writeMapViewSession({
          ...session,
          rooms: mergeRoomLists(
            session.rooms.filter((item) => item.id !== room.id),
            undefined,
          ),
          selectedId: null,
        });
      }
      router.push("/", { scroll: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "방 삭제에 실패했습니다.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <header className="room-header">
      <div className="room-header__identity">
        <p className="room-header__brand">IEUM PIXEL</p>
        <h1 className="room-header__name">{room.name}</h1>
        <p className="room-header__meta">
          {room.category}
          <span aria-hidden> · </span>
          {room.topic}
          <span aria-hidden> · </span>
          접속 {displayOccupants}명
          {transport ? (
            <>
              <span aria-hidden> · </span>
              {transport === "supabase" ? "Supabase" : "SSE"}
            </>
          ) : null}
        </p>
        {error ? <p className="room-header__error">{error}</p> : null}
      </div>

      <div className="room-header__actions">
        <span className="room-header__you">
          {avatar ? (
            <PixelAvatar
              config={avatar}
              size="xs"
              className="room-header__avatar"
              title={nickname}
            />
          ) : null}
          you · {nickname}
        </span>
        {isHost ? (
          confirming ? (
            <div className="room-header__confirm">
              <p className="room-header__confirm-text">
                정말 삭제할까요? 되돌릴 수 없습니다.
              </p>
              <button
                type="button"
                className="room-header__delete room-header__delete--danger"
                onClick={() => {
                  void handleDelete();
                }}
                disabled={deleting}
              >
                {deleting ? "삭제 중…" : "삭제 확정"}
              </button>
              <button
                type="button"
                className="room-header__leave"
                onClick={() => setConfirming(false)}
                disabled={deleting}
              >
                취소
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="room-header__delete"
              onClick={() => setConfirming(true)}
            >
              방 삭제
            </button>
          )
        ) : null}
        <button
          type="button"
          className="room-header__leave"
          onClick={handleLeave}
        >
          ← 맵으로
        </button>
      </div>
    </header>
  );
}
