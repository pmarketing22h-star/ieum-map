"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  peekCachedPublicAvatar,
  peekCachedPublicNickname,
} from "@/lib/auth/public-profiles";
import {
  trustChatDisplay,
  trustPeerDisplay,
} from "@/lib/auth/presence-trust";
import { isDbMemberChatTrustEnabled } from "@/lib/chat/db-trust";
import { useAuth } from "@/lib/auth/use-auth";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { saveGuestIdentity, type GuestIdentity } from "@/lib/guest/identity";
import {
  mergeRoomLists,
  readMapViewSession,
  writeMapViewSession,
} from "@/lib/map/view-session";
import { connectRoomChannel } from "@/lib/realtime/channel";
import { publishMapPresence } from "@/lib/realtime/map-active-channel";
import { createSpawnPose } from "@/lib/realtime/spawn";
import type {
  ChatMessage,
  LocalPose,
  PeerPose,
  RoomSyncChannel,
  RoomSyncEvent,
} from "@/lib/realtime/types";
import { clearHostToken } from "@/lib/rooms/host-token";
import type { Room } from "@/lib/rooms/types";
import { verifyRoomGone } from "@/lib/rooms/verify-room-gone";
import { ChatDock } from "./ChatDock";
import { JoinGate } from "./JoinGate";
import { PhaserHost } from "./PhaserHost";
import { RoomHeader } from "./RoomHeader";

interface RoomExperienceProps {
  room: Room;
}

/**
 * Phase 5.5.4 B1/B2.2F — enrich profiles_public for:
 * - Auth-attested self (API 2xx), and
 * - DB-attested chat UUIDs when gate ON + non-null sender_user_id.
 * Never upgrade broadcast-claimed userId → member lookalike.
 * Profile fetch fail → keep nick/tier; avatar stays null (fail safe).
 */
function withTrustedDisplay(
  event: RoomSyncEvent,
  attestedSelfUserId: string | null,
  selfSessionId: string,
): RoomSyncEvent {
  if (event.type === "peer_join" || event.type === "peer_move") {
    return {
      ...event,
      peer: enrichTrustedPeer(event.peer, attestedSelfUserId, selfSessionId),
    };
  }
  if (event.type === "snapshot") {
    return {
      ...event,
      peers: event.peers.map((peer) =>
        enrichTrustedPeer(peer, attestedSelfUserId, selfSessionId),
      ),
      messages: event.messages.map((message) =>
        enrichTrustedChat(message, attestedSelfUserId, selfSessionId),
      ),
    };
  }
  if (event.type === "chat") {
    return {
      ...event,
      message: enrichTrustedChat(
        event.message,
        attestedSelfUserId,
        selfSessionId,
      ),
    };
  }
  return event;
}

function enrichTrustedPeer(
  peer: PeerPose,
  attestedSelfUserId: string | null,
  selfSessionId: string,
): PeerPose {
  const trusted = trustPeerDisplay(peer, attestedSelfUserId, selfSessionId);
  if (trusted.displayTier !== "member" || !trusted.userId) return trusted;
  const liveNick = peekCachedPublicNickname(trusted.userId);
  const liveAvatar = peekCachedPublicAvatar(trusted.userId);
  let next = trusted;
  if (liveNick && liveNick !== trusted.nickname) {
    next = { ...next, nickname: liveNick };
  }
  // Attested self only — never invent Google photos; pixel avatar_json only.
  if (liveAvatar) {
    next = { ...next, avatar: liveAvatar };
  }
  return next;
}

function enrichTrustedChat(
  message: ChatMessage,
  attestedSelfUserId: string | null,
  selfSessionId: string,
): ChatMessage {
  const trusted = trustChatDisplay(
    message,
    attestedSelfUserId,
    selfSessionId,
  );
  if (trusted.displayTier !== "member" || !trusted.userId) return trusted;
  // profiles_public only for server self or DB-attested (gate ON) UUIDs.
  const liveNick = peekCachedPublicNickname(trusted.userId);
  const liveAvatar = peekCachedPublicAvatar(trusted.userId);
  let next = trusted;
  if (liveNick && liveNick !== trusted.nickname) {
    next = { ...next, nickname: liveNick };
  }
  if (liveAvatar && !trusted.avatar) {
    next = { ...next, avatar: liveAvatar };
  }
  return next;
}

/**
 * Phase 5.4.2 / 5.4.3 / 5.5.4 B1 — member profiles win over guest localStorage
 * for the local Auth path only. Wait for Auth+profile before joining as guest
 * while logged in. Remotes never get profiles_public enrich from claimed UUID.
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
  const [peerAvatarBySession, setPeerAvatarBySession] = useState<
    Map<string, PixelAvatarConfig | null>
  >(() => new Map());
  const [profileTick, setProfileTick] = useState(0);

  // Clear guest join choice on account switch; drop public nick/avatar cache.
  useEffect(() => {
    setGuestActor(null);
    clearPublicProfileCache();
    setPeerAvatarBySession(new Map());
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

  /** Auth UUID only when local actor is a completed member — never from Realtime. */
  const attestedSelfUserId =
    actor?.kind === "member" && actor.userId ? actor.userId : null;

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
    setPeerAvatarBySession(new Map());

    // B1/B2.2A: attested self always; DB-attested chat UUIDs only when gate ON.
    if (attestedSelfUserId) {
      void fetchPublicProfilesByIds([attestedSelfUserId], { force: true }).then(
        () => setProfileTick((n) => n + 1),
      );
    }

    let closedHandling = false;
    const unsub = next.subscribe((raw) => {
      const event = withTrustedDisplay(
        raw,
        attestedSelfUserId,
        identity.sessionId,
      );

      if (isDbMemberChatTrustEnabled()) {
        const ids: string[] = [];
        if (event.type === "chat" && event.message.displayTier === "member") {
          const uid = event.message.userId?.trim();
          if (uid) ids.push(uid);
        }
        if (event.type === "snapshot") {
          for (const message of event.messages) {
            if (message.displayTier !== "member") continue;
            const uid = message.userId?.trim();
            if (uid) ids.push(uid);
          }
        }
        if (ids.length) {
          void fetchPublicProfilesByIds(ids).then(() =>
            setProfileTick((n) => n + 1),
          );
        }
      }

      if (
        event.type === "peer_join" ||
        event.type === "peer_move" ||
        event.type === "snapshot"
      ) {
        setPeerAvatarBySession((prev) => {
          const map = new Map(prev);
          const peers =
            event.type === "snapshot" ? event.peers : [event.peer];
          for (const peer of peers) {
            // Attested member avatar only; remotes stay palette (null here).
            map.set(peer.sessionId, peer.avatar ?? null);
          }
          return map;
        });
      }
      if (event.type === "peer_leave") {
        setPeerAvatarBySession((prev) => {
          if (!prev.has(event.sessionId)) return prev;
          const map = new Map(prev);
          map.delete(event.sessionId);
          return map;
        });
      }

      if (event.type === "room_closed") {
        // P0: unauthenticated broadcast is a soft signal only.
        // Confirm GET room → 404 before clearHostToken + kick.
        // Network / 5xx / timeout ≠ deleted (keep token + stay).
        if (closedHandling) return;
        closedHandling = true;
        void (async () => {
          const verdict = await verifyRoomGone(room.id);
          if (verdict !== "gone") {
            closedHandling = false;
            return;
          }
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
          router.push("/map", { scroll: false });
        })();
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
  }, [actor, attestedSelfUserId, room.id, router]);

  function handleGuestJoin(identity: GuestIdentity) {
    if (userId) return;
    const saved = saveGuestIdentity(identity.nickname, identity.avatarId);
    setGuestActor(roomIdentityFromGuest(saved));
  }

  const resolveChatAvatar = useCallback(
    (message: ChatMessage): PixelAvatarConfig | null => {
      // B2/B2.2A: custom avatar for server-verified or DB-attested member chat.
      if (message.displayTier === "member" && message.userId?.trim()) {
        const fromServer =
          message.trustSource === "server" && message.serverVerified;
        const fromDb =
          message.trustSource === "db" && isDbMemberChatTrustEnabled();
        if (fromServer || fromDb) {
          if (message.avatar) return message.avatar;
          const fromPublic = peekCachedPublicAvatar(message.userId.trim());
          if (fromPublic) return fromPublic;
          if (message.sessionId === actor?.sessionId) {
            return actor.avatar ?? null;
          }
        }
      }
      // Guests / open Realtime / DB history: palette or self guest look only.
      if (message.sessionId === actor?.sessionId) {
        return actor?.kind === "member"
          ? (actor.avatar ?? null)
          : (actor?.avatar ?? null);
      }
      // Remote Presence avatar_json = B3 later (palette only here).
      return peerAvatarBySession.get(message.sessionId) ?? null;
    },
    [actor, peerAvatarBySession, profileTick],
  );

  // Stable channel wrapper — do NOT depend on profileTick (that remounted
  // PhaserHost + cleared ChatDock on every peer chat/profile enrich).
  // withTrustedDisplay peeks live cache at event time; resolveChatAvatar
  // still reacts to profileTick for already-rendered bubbles.
  const liveChannel = useMemo(() => {
    if (!channel || !actor) return null;
    const selfSessionId = actor.sessionId;
    return {
      ...channel,
      subscribe(handler: (event: RoomSyncEvent) => void) {
        return channel.subscribe((event) =>
          handler(
            withTrustedDisplay(event, attestedSelfUserId, selfSessionId),
          ),
        );
      },
    } satisfies RoomSyncChannel;
  }, [channel, actor, attestedSelfUserId]);

  // Memoize so PhaserHost / ChatDock do not see a fresh object every render
  // (occupancy / peerAvatar / profileTick re-renders used to remount Phaser).
  const identity = useMemo(
    () => (actor ? toGuestIdentity(actor) : null),
    [actor],
  );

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
                  router.push("/map", { scroll: false });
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

  if (!actor || !identity) {
    return (
      <div className="room-experience room-experience--gate">
        <JoinGate roomName={room.name} onJoin={handleGuestJoin} />
      </div>
    );
  }

  // Self header: Auth path only (attested member → profiles_public / own profile).
  const headerNick =
    (attestedSelfUserId && peekCachedPublicNickname(attestedSelfUserId)) ||
    identity.nickname;
  const headerAvatar =
    (attestedSelfUserId && peekCachedPublicAvatar(attestedSelfUserId)) ||
    identity.avatar ||
    null;

  return (
    <div className="room-experience">
      <RoomHeader
        room={room}
        displayOccupants={occupancy}
        nickname={headerNick}
        avatar={headerAvatar}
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
          resolveAvatar={resolveChatAvatar}
        />
      ) : null}
    </div>
  );
}
