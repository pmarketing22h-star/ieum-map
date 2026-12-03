"use client";

import { useRouter } from "next/navigation";
import type { Room } from "@/lib/rooms/types";

interface RoomHeaderProps {
  room: Room;
  displayOccupants: number;
  nickname: string;
  transport?: "sse" | "supabase";
}

export function RoomHeader({
  room,
  displayOccupants,
  nickname,
  transport,
}: RoomHeaderProps) {
  const router = useRouter();

  function handleLeave() {
    // Soft App Router nav — no full document reload / beforeunload prompt.
    router.push("/", { scroll: false });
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
      </div>

      <div className="room-header__actions">
        <span className="room-header__you">you · {nickname}</span>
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
