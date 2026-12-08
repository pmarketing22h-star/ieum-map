"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  roomIdentityFromGuest,
  roomIdentityFromMember,
  readGuestRoomIdentity,
  toGuestIdentity,
  type RoomActorIdentity,
} from "@/lib/auth/room-identity";
import {
  clearPublicProfileCache,
  fetchPublicProfilesByIds,
  peekCachedPublicNickname,
} from "@/lib/auth/public-profiles";
import { useAuth } from "@/lib/auth/use-auth";
import { saveGuestIdentity, type GuestIdentity } from "@/lib/guest/identity";
import {
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
} from "@/lib/map/view-session";
import { connectRoomChannel } from "@/lib/realtime/channel";
import { publishMapPresence } from "@/lib/realtime/map-active-channel";
import { createSpawnPose } from "@/lib/realtime/spawn";
import type { LocalPose, RoomSyncChannel, RoomSyncEvent } from "@/lib/realtime/types";
import { clearHostToken } from "@/lib/rooms/host-token";
import type { Room } from "@/lib/rooms/types";
import { ChatDock } from "./ChatDock";
import { JoinGate } from "./JoinGate";
import { PhaserHost } from "./PhaserHost";
import { RoomHeader } from "./RoomHeader";

interface RoomExperienceProps {
  room: Room;
}

function withLivePeerNicks(event: RoomSyncEvent): RoomSyncEvent {
  if (event.type === "peer_join" || event.type === "peer_move") {
    const uid = event.peer.userId?.trim();
    if (uid) {
      const live = peekCachedPublicNickname(uid);
      if (live && live !== event.peer.nickname) {
        return { ...event, peer: { ...event.peer, nickname: live } };
      }
    }
  }
  if (event.type === "snapshot") {
    return {
      ...event,
      peers: event.peers.map((peer) => {
        const uid = peer.userId?.trim();
        if (!uid) return peer;
        const live = peekCachedPublicNickname(uid);
        return live ? { ...peer, nickname: live } : peer;
      }),
    };
  }
  return event;
}

/**
 * Phase 5.4.2 — member profiles win over guest localStorage.
 * Wait for Auth+profile before joining as guest while logged in.
 */
export function RoomExperience({ room }: RoomExperienceProps) {
  const router = useRouter();
  const { ready, userId, profile, profileReady, signOut } = useAuth();

  const memberActor = useMemo(() => {
    if (!userId || !profileReady) return null;
    if (!profile?.onboardingCompleted) return null;
    return roomIdentityFromMember(userId, profile);
  }, [userId, profileReady, profile]);

  const [guestActor, setGuestActor] = useState<RoomActorIdentity | null>(null);
  const [channel, setChannel] = useState<RoomSyncChannel | null>(null);
  const [spawn, setSpawn] = useState<LocalPose | null>(null);
  const [occupancy, setOccupancy] = useState(1);
  const [closedNotice, setClosedNotice] = useState(false);

  // Clear guest join choice on account switch; drop public nick cache.
  useEffect(() => {
    setGuestActor(null);
    clearPublicProfileCache();
  }, [userId]);

  // Guests: restore prior guest identity (never while a member session is loading).
  useEffect(() => {
    if (!ready) return;
    if (userId) return;
    if (guestActor) return;
    const existing = readGuestRoomIdentity();
    if (existing) setGuestActor(existing);
  }, [ready, userId, guestActor]);

  const actor: RoomActorIdentity | null = userId ? memberActor : guestActor;

  const waitingProfile = Boolean(userId) && (!ready || !profileReady);
  const needsOnboarding =
    Boolean(userId) &&
    profileReady &&
    (!profile?.onboardingCompleted || !memberActor);

  useEffect(() => {
    if (!actor) {
      setChannel(null);
      setSpawn(null);
      return;
    }
    const identity = toGuestIdentity(actor);
    const pose = createSpawnPose();
    const next = connectRoomChannel(room.id, identity, pose);
    const mapPresence = publishMapPresence(room.id, identity.sessionId);
    setSpawn(pose);
    setChannel(next);
    setOccupancy(1);

    const knownUserIds = new Set<string>();
    if (actor.userId) knownUserIds.add(actor.userId);
    void fetchPublicProfilesByIds([...knownUserIds]);

    const unsub = next.subscribe((raw) => {
      if (raw.type === "peer_join" || raw.type === "snapshot") {
        const ids: string[] = [];
        if (raw.type === "peer_join") {
          const uid = raw.peer.userId?.trim();
          if (uid) ids.push(uid);
        } else {
          for (const peer of raw.peers) {
            const uid = peer.userId?.trim();
            if (uid) ids.push(uid);
          }
        }
        for (const id of ids) knownUserIds.add(id);
        if (ids.length) void fetchPublicProfilesByIds(ids);
      }

      const event = withLivePeerNicks(raw);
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
  }, [actor, room.id, router]);

  function handleGuestJoin(identity: GuestIdentity) {
    if (userId) return;
    const saved = saveGuestIdentity(identity.nickname, identity.avatarId);
    setGuestActor(roomIdentityFromGuest(saved));
  }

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

  if (waitingProfile) {
    return (
      <div className="room-experience room-experience--gate">
        <div className="join-gate">
          <div className="join-gate__panel">
            <p className="join-gate__eyebrow">PROFILE…</p>
            <h1 className="join-gate__title">회원 프로필 확인 중</h1>
            <p className="join-gate__copy">
              게스트 닉으로 들어가지 않아요. 잠시만 기다려 주세요.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <div className="room-experience room-experience--gate">
        <div className="join-gate">
          <div className="join-gate__panel">
            <p className="join-gate__eyebrow">ONBOARDING</p>
            <h1 className="join-gate__title">프로필을 먼저 완성해 주세요</h1>
            <p className="join-gate__copy">
              MY ROOM 닉네임·아바타·관심사가 있어야 회원으로 입장할 수 있어요.
            </p>
            <button
              type="button"
              className="join-gate__enter"
              onClick={() => router.push("/onboarding")}
            >
              온보딩으로
            </button>
            <button
              type="button"
              className="join-gate__enter"
              style={{ marginTop: "0.5rem" }}
              onClick={() => {
                void (async () => {
                  await signOut();
                  router.push("/", { scroll: false });
                })();
              }}
            >
              로그아웃 후 게스트로
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!actor) {
    return (
      <div className="room-experience room-experience--gate">
        <JoinGate roomName={room.name} onJoin={handleGuestJoin} />
      </div>
    );
  }

  const identity = toGuestIdentity(actor);
  const headerNick =
    (actor.userId && peekCachedPublicNickname(actor.userId)) ||
    identity.nickname;

  const liveChannel = useMemo(() => {
    if (!channel) return null;
    return {
      ...channel,
      subscribe(handler: (event: RoomSyncEvent) => void) {
        return channel.subscribe((event) => handler(withLivePeerNicks(event)));
      },
    } satisfies RoomSyncChannel;
  }, [channel]);

  return (
    <div className="room-experience">
      <RoomHeader
        room={room}
        displayOccupants={occupancy}
        nickname={headerNick}
        transport={liveChannel?.transport}
      />
      <div className="room-experience__stage">
        <div className="room-experience__frame">
          {liveChannel && spawn ? (
            <PhaserHost
              identity={identity}
              channel={liveChannel}
              spawn={spawn}
              onOccupancy={setOccupancy}
            />
          ) : (
            <div className="ieum-map-loading">동기화 연결 중…</div>
          )}
        </div>
      </div>
      {liveChannel ? (
        <ChatDock
          roomName={room.name}
          channel={liveChannel}
          selfSessionId={identity.sessionId}
        />
      ) : null}
    </div>
  );
}
