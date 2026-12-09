"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, use } from "react";
import { readMapViewSession } from "@/lib/map/view-session";
import { fetchRoom } from "@/lib/rooms/client";
import { clearEnterRoom, readEnterRoom } from "@/lib/rooms/enter-session";
import type { Room } from "@/lib/rooms/types";
import { RoomExperience } from "./RoomExperience";

interface RoomPageClientProps {
  params: Promise<{ id: string }>;
}

function resolveBootstrapRoom(roomId: string): Room | null {
  const fromEnter = readEnterRoom(roomId);
  if (fromEnter) return fromEnter;
  const session = readMapViewSession();
  return session?.rooms.find((room) => room.id === roomId) ?? null;
}

/**
 * Client room entry: paint immediately from map/enter snapshot, then confirm
 * with GET /api/rooms/[id]. Avoids Suspense blank that feels like a full reload.
 */
export function RoomPageClient({ params }: RoomPageClientProps) {
  const { id } = use(params);
  const router = useRouter();
  const [room, setRoom] = useState<Room | null>(() => resolveBootstrapRoom(id));
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cached = resolveBootstrapRoom(id);
    if (cached) {
      setRoom(cached);
      setMissing(false);
      setLoadError(null);
    } else {
      setRoom(null);
    }

    void (async () => {
      try {
        const latest = await fetchRoom(id);
        if (cancelled) return;
        if (!latest) {
          if (!cached) setMissing(true);
          setLoadError(cached ? null : "방을 찾을 수 없습니다.");
          return;
        }
        setRoom(latest);
        setMissing(false);
        setLoadError(null);
        clearEnterRoom();
      } catch (err) {
        if (cancelled) return;
        // Keep cached room so soft-enter still shows the room screen.
        if (!cached) {
          setLoadError(
            err instanceof Error ? err.message : "방을 불러오지 못했습니다.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (missing || (!room && loadError)) {
    return (
      <div className="room-experience room-experience--gate">
        <div className="join-gate">
          <div className="join-gate__panel">
            <p className="join-gate__eyebrow">NOT FOUND</p>
            <h1 className="join-gate__title">방을 찾을 수 없습니다</h1>
            <p className="join-gate__copy">{loadError ?? "맵으로 돌아가 다시 선택해 주세요."}</p>
            <button
              type="button"
              className="join-gate__enter"
              onClick={() => router.push("/map", { scroll: false })}
            >
              맵으로
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="room-experience room-experience--gate">
        <div className="join-gate">
          <div className="join-gate__panel">
            <p className="join-gate__eyebrow">LOADING…</p>
            <h1 className="join-gate__title">픽셀 룸</h1>
          </div>
        </div>
      </div>
    );
  }

  return <RoomExperience room={room} />;
}
