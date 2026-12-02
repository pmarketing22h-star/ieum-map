"use client";

import { useEffect, useState } from "react";
import {
  peekNickname,
  readGuestIdentity,
  type GuestIdentity,
} from "@/lib/guest/identity";
import type { Room } from "@/lib/rooms/types";
import { ChatDock } from "./ChatDock";
import { JoinGate } from "./JoinGate";
import { PhaserHost } from "./PhaserHost";
import { RoomHeader } from "./RoomHeader";

interface RoomExperienceProps {
  room: Room;
}

export function RoomExperience({ room }: RoomExperienceProps) {
  const [ready, setReady] = useState(false);
  const [identity, setIdentity] = useState<GuestIdentity | null>(null);
  const [nicknameHint, setNicknameHint] = useState("");

  useEffect(() => {
    const existing = readGuestIdentity();
    setIdentity(existing);
    setNicknameHint(existing?.nickname || peekNickname());
    setReady(true);
  }, []);

  const stubCount = Math.max(1, Math.min(3, (room.occupantCount ?? 1) - 1 || 2));
  const displayOccupants = identity
    ? Math.max(room.occupantCount, stubCount + 1)
    : room.occupantCount;

  if (!ready) {
    return (
      <div className="room-experience room-experience--gate">
        <div className="join-gate">
          <div className="join-gate__panel">
            <p className="join-gate__eyebrow">LOADING…</p>
            <h1 className="join-gate__title">{room.name}</h1>
          </div>
        </div>
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="room-experience room-experience--gate">
        <JoinGate
          roomName={room.name}
          initialNickname={nicknameHint}
          onJoin={setIdentity}
        />
      </div>
    );
  }

  return (
    <div className="room-experience">
      <RoomHeader
        room={room}
        displayOccupants={displayOccupants}
        nickname={identity.nickname}
      />
      <div className="room-experience__stage">
        <div className="room-experience__frame">
          <PhaserHost identity={identity} stubCount={stubCount} />
        </div>
      </div>
      <ChatDock roomName={room.name} />
    </div>
  );
}
