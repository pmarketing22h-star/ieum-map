"use client";

import { useEffect, useState } from "react";
import {
  peekNickname,
  readGuestIdentity,
  type GuestIdentity,
} from "@/lib/guest/identity";
import { connectRoomChannel } from "@/lib/realtime/channel";
import { createSpawnPose } from "@/lib/realtime/spawn";
import type { LocalPose, RoomSyncChannel } from "@/lib/realtime/types";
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
  const [channel, setChannel] = useState<RoomSyncChannel | null>(null);
  const [spawn, setSpawn] = useState<LocalPose | null>(null);
  const [occupancy, setOccupancy] = useState(1);

  useEffect(() => {
    const existing = readGuestIdentity();
    setIdentity(existing);
    setNicknameHint(existing?.nickname || peekNickname());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!identity) {
      setChannel(null);
      setSpawn(null);
      return;
    }
    const pose = createSpawnPose();
    const next = connectRoomChannel(room.id, identity, pose);
    setSpawn(pose);
    setChannel(next);
    setOccupancy(1);
    const unsub = next.subscribe((event) => {
      if ("occupancy" in event) setOccupancy(event.occupancy);
    });
    return () => {
      unsub();
      void next.disconnect();
      setChannel(null);
      setSpawn(null);
    };
  }, [identity, room.id]);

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
        displayOccupants={occupancy}
        nickname={identity.nickname}
        transport={channel?.transport}
      />
      <div className="room-experience__stage">
        <div className="room-experience__frame">
          {channel && spawn ? (
            <PhaserHost
              identity={identity}
              channel={channel}
              spawn={spawn}
              onOccupancy={setOccupancy}
            />
          ) : (
            <div className="ieum-map-loading">동기화 연결 중…</div>
          )}
        </div>
      </div>
      {channel ? (
        <ChatDock
          roomName={room.name}
          channel={channel}
          selfSessionId={identity.sessionId}
        />
      ) : null}
    </div>
  );
}
