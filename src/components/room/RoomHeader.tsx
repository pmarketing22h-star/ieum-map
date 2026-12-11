"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { CreatorByline } from "@/components/map/CreatorByline";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import {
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

/**
 * Phase 5.4.4 — cozy room chrome: title + creator, participants, back to map, host tools.
 */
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
    router.push("/map", { scroll: false });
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
      // deleteRoomRequest confirms GET 404, clears hostToken, tombstones map session.
      // On failure it keeps hostToken and throws (KO error below).
      await deleteRoomRequest(room.id, token);
      router.push("/map", { scroll: false });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "방 삭제에 실패했습니다.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <header className="room-header">
      <div className="room-header__identity">
        <p className="room-header__brand">COZY PIXEL ROOM</p>
        <div className="room-header__title-row">
          <h1 className="room-header__name">{room.name}</h1>
          <p className="room-header__meta room-header__meta--inline">
            <span
              className="room-header__chip room-header__chip--soft"
              aria-label={`참여자 ${displayOccupants}명`}
            >
              <span className="room-header__chip-full">
                참여자 {displayOccupants}명
              </span>
              <span className="room-header__chip-short">
                {displayOccupants}명
              </span>
            </span>
            {transport ? (
              <span className="room-header__chip room-header__chip--soft room-header__chip--transport">
                {transport === "supabase" ? "Live" : "SSE"}
              </span>
            ) : null}
          </p>
        </div>
        <div className="room-header__byline">
          <CreatorByline room={room} />
        </div>
        <p className="room-header__meta room-header__meta--desktop">
          <span className="room-header__chip">{room.category}</span>
          <span className="room-header__chip room-header__chip--soft">
            참여자 {displayOccupants}명
          </span>
          {transport ? (
            <span className="room-header__chip room-header__chip--soft">
              {transport === "supabase" ? "Live" : "SSE"}
            </span>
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
          <span className="room-header__you-nick">{nickname}</span>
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
                className="room-header__leave room-header__leave--ghost"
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
              aria-label="방 삭제"
            >
              <span className="room-header__label-full">방 삭제</span>
              <span className="room-header__label-short">삭제</span>
            </button>
          )
        ) : null}
        <button
          type="button"
          className="room-header__leave"
          onClick={handleLeave}
          aria-label="맵으로"
        >
          <span className="room-header__label-full">← 맵으로</span>
          <span className="room-header__label-short">← 맵</span>
        </button>
      </div>
    </header>
  );
}
