"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreatorByline } from "@/components/map/CreatorByline";
import { INTEREST_CATALOG } from "@/lib/auth/interests";
import type { InterestMatch } from "@/lib/matching";
import { writeEnterRoom } from "@/lib/rooms/enter-session";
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
  /** Real Presence count (≥1 when active). Never mock. */
  liveCount?: number;
  /** Phase 6.2 — member ∩ room tags; purple star copy when matched. */
  interestMatch?: InterestMatch | null;
}

const SLUG_LABEL = new Map(INTEREST_CATALOG.map((t) => [t.slug, t.labelKo]));

function formatPin(lat: number, lng: number): string {
  return `${lat.toFixed(3)}°, ${lng.toFixed(3)}°`;
}

/**
 * Phase 5.4.4 — village board / invite card on the map.
 * Cream card + sage border; keeps join/close/host delete + marker behavior.
 */
export function RoomPreview({
  room,
  onClose,
  onDeleted,
  assumeHost = false,
  liveCount = 0,
  interestMatch = null,
}: RoomPreviewProps) {
  const router = useRouter();
  const coverUrl = room.coverUrl?.trim() || null;
  const isHost = useIsRoomHost(room.id, assumeHost);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [entering, setEntering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = liveCount >= 1;

  useEffect(() => {
    setConfirming(false);
    setDeleting(false);
    setEntering(false);
    setError(null);
  }, [room.id]);

  useEffect(() => {
    router.prefetch(`/room/${room.id}`);
  }, [router, room.id]);

  function handleEnter() {
    if (entering) return;
    setEntering(true);
    writeEnterRoom(room);
    router.push(`/room/${room.id}`, { scroll: false });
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
      onDeleted?.(room.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "방 삭제에 실패했습니다.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <aside
      className={`room-preview${active ? " room-preview--active" : ""}`}
      role="dialog"
      aria-label={`${room.name} 초대 카드`}
    >
      <div className="room-preview__board-edge" aria-hidden />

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
        <span
          className={`room-preview__live${active ? " is-on" : ""}`}
          aria-live="polite"
        >
          {active ? `● ${liveCount}명 접속` : "○ 쉬는 중"}
        </span>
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
        <p className="room-preview__eyebrow">VILLAGE BOARD</p>
        <h2 className="room-preview__name">{room.name}</h2>
        <p className="room-preview__location" title="지도 핀 위치">
          PIN {formatPin(room.lat, room.lng)}
        </p>

        <div className="room-preview__tags" aria-label="태그">
          <span className="room-preview__tag">{room.category}</span>
          {room.topic ? (
            <span className="room-preview__tag room-preview__tag--topic">
              {room.topic}
            </span>
          ) : null}
          {(room.interestSlugs ?? []).map((slug) => (
            <span key={slug} className="room-preview__tag room-preview__tag--interest">
              {SLUG_LABEL.get(slug) ?? slug}
            </span>
          ))}
        </div>

        {interestMatch?.matched ? (
          <p className="room-preview__match" role="status">
            <span className="room-preview__match-star" aria-hidden>
              ✦
            </span>
            내 취향과 일치해요!
            {interestMatch.matchedTags.length > 0 ? (
              <span className="room-preview__match-tags">
                {" "}
                ·{" "}
                {interestMatch.matchedTags
                  .map((s) => SLUG_LABEL.get(s) ?? s)
                  .join(", ")}
              </span>
            ) : null}
          </p>
        ) : null}

        {room.intro ? (
          <p className="room-preview__intro">{room.intro}</p>
        ) : null}

        <div className="room-preview__meta">
          <CreatorByline room={room} className="room-preview__host" />
          <span className="room-preview__count">
            {active ? `참여자 ${liveCount}` : "참여자 —"}
          </span>
        </div>

        {error ? <p className="room-preview__error">{error}</p> : null}

        <div className="room-preview__actions">
          <button
            type="button"
            className="room-preview__enter"
            onClick={handleEnter}
            disabled={entering}
          >
            {entering ? "입장 중…" : "방 입장하기"}
          </button>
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
