"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  peekNickname,
  readGuestIdentity,
  saveGuestIdentity,
  type GuestIdentity,
} from "@/lib/guest/identity";
import {
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
} from "@/lib/map/view-session";
import { connectRoomChannel } from "@/lib/realtime/channel";
import { publishMapPresence } from "@/lib/realtime/map-active-channel";
import { createSpawnPose } from "@/lib/realtime/spawn";
import type { LocalPose, RoomSyncChannel } from "@/lib/realtime/types";
import { clearHostToken } from "@/lib/rooms/host-token";
import type { Room } from "@/lib/rooms/types";
import { ChatDock } from "./ChatDock";
import { JoinGate } from "./JoinGate";
import { PhaserHost } from "./PhaserHost";
import { RoomHeader } from "./RoomHeader";

interface RoomExperienceProps {
  room: Room;
}

/**
 * Prefer an existing full identity; if create already stored a nickname but no
 * avatar yet, complete with the default avatar so the first enter shows the
 * room screen instead of a JoinGate "reload".
 */
function bootstrapIdentity(): {
  identity: GuestIdentity | null;
  nicknameHint: string;
} {
  if (typeof window === "undefined") {
    return { identity: null, nicknameHint: "" };
  }
  const existing = readGuestIdentity();
  if (existing) {
    return { identity: existing, nicknameHint: existing.nickname };
  }
  const nick = peekNickname();
  if (nick) {
    return {
      identity: saveGuestIdentity(nick, "mint"),
      nicknameHint: nick,
    };
  }
  return { identity: null, nicknameHint: "" };
}

export function RoomExperience({ room }: RoomExperienceProps) {
  const router = useRouter();
  const [boot] = useState(() => bootstrapIdentity());
  const [identity, setIdentity] = useState<GuestIdentity | null>(
    () => boot.identity,
  );
  const [nicknameHint] = useState(() => boot.nicknameHint);
  const [channel, setChannel] = useState<RoomSyncChannel | null>(null);
  const [spawn, setSpawn] = useState<LocalPose | null>(null);
  const [occupancy, setOccupancy] = useState(1);
  const [closedNotice, setClosedNotice] = useState(false);

  useEffect(() => {
    if (!identity) {
      setChannel(null);
      setSpawn(null);
      return;
    }
    const pose = createSpawnPose();
    const next = connectRoomChannel(room.id, identity, pose);
    // Phase 3: register on map-wide active hub (real presence only).
    const mapPresence = publishMapPresence(room.id, identity.sessionId);
    setSpawn(pose);
    setChannel(next);
    setOccupancy(1);
    const unsub = next.subscribe((event) => {
      if (event.type === "room_closed") {
        clearHostToken(room.id);
        mapPresence.disconnect();
        const session = readMapViewSession();
        if (session) {
          const rooms = mergeRoomLists(
            session.rooms.filter((item) => item.id !== room.id),
            undefined,
          );
          writeMapViewSession({
            ...session,
            rooms,
            selectedId: null,
          });
        }
        setClosedNotice(true);
        router.push("/", { scroll: false });
        return;
      }
      if ("occupancy" in event) setOccupancy(event.occupancy);
    });
    return () => {
      unsub();
      mapPresence.disconnect();
      void next.disconnect();
      setChannel(null);
      setSpawn(null);
    };
  }, [identity, room.id, router]);

  if (closedNotice) {
    return (
      <div className="room-experience room-experience--gate">
        <div className="join-gate">
          <div className="join-gate__panel">
            <p className="join-gate__eyebrow">ROOM CLOSED</p>
            <h1 className="join-gate__title">방이 삭제되었습니다</h1>
            <p className="join-gate__copy">맵으로 돌아가는 중…</p>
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
