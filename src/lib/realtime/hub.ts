import type { AvatarId } from "@/lib/guest/identity";
import type { Facing, PeerPose } from "./types";

export interface HubPeer extends PeerPose {
  lastSeen: number;
}

type Listener = (chunk: string) => void;

interface RoomBucket {
  peers: Map<string, HubPeer>;
  listeners: Map<string, Set<Listener>>;
}

const STALE_MS = 12_000;

declare global {
  // eslint-disable-next-line no-var
  var __ieumPresenceHub: Map<string, RoomBucket> | undefined;
}

function store(): Map<string, RoomBucket> {
  if (!globalThis.__ieumPresenceHub) {
    globalThis.__ieumPresenceHub = new Map();
  }
  return globalThis.__ieumPresenceHub;
}

function bucket(roomId: string): RoomBucket {
  const rooms = store();
  let room = rooms.get(roomId);
  if (!room) {
    room = { peers: new Map(), listeners: new Map() };
    rooms.set(roomId, room);
  }
  return room;
}

function occupancy(room: RoomBucket): number {
  return room.peers.size;
}

function toPose(peer: HubPeer): PeerPose {
  return {
    sessionId: peer.sessionId,
    nickname: peer.nickname,
    avatarId: peer.avatarId,
    x: peer.x,
    y: peer.y,
    facing: peer.facing,
    updatedAt: peer.updatedAt,
  };
}

function encode(data: unknown): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

function broadcast(roomId: string, payload: unknown, exceptSession?: string) {
  const room = bucket(roomId);
  const chunk = encode(payload);
  for (const [sessionId, set] of room.listeners) {
    if (exceptSession && sessionId === exceptSession) continue;
    for (const listener of set) listener(chunk);
  }
}

function send(roomId: string, sessionId: string, payload: unknown) {
  const room = bucket(roomId);
  const chunk = encode(payload);
  const set = room.listeners.get(sessionId);
  if (!set) return;
  for (const listener of set) listener(chunk);
}

export function pruneStale(roomId: string): void {
  const room = bucket(roomId);
  const now = Date.now();
  for (const [sessionId, peer] of room.peers) {
    if (now - peer.lastSeen > STALE_MS) {
      room.peers.delete(sessionId);
      room.listeners.delete(sessionId);
      broadcast(roomId, {
        type: "peer_leave",
        sessionId,
        occupancy: occupancy(room),
      });
    }
  }
}

export function hubJoin(input: {
  roomId: string;
  sessionId: string;
  nickname: string;
  avatarId: AvatarId;
  x: number;
  y: number;
  facing: Facing;
}): PeerPose {
  pruneStale(input.roomId);
  const room = bucket(input.roomId);
  const peer: HubPeer = {
    sessionId: input.sessionId,
    nickname: input.nickname,
    avatarId: input.avatarId,
    x: input.x,
    y: input.y,
    facing: input.facing,
    updatedAt: Date.now(),
    lastSeen: Date.now(),
  };
  room.peers.set(input.sessionId, peer);
  broadcast(
    input.roomId,
    { type: "peer_join", peer: toPose(peer), occupancy: occupancy(room) },
    input.sessionId,
  );
  return toPose(peer);
}

export function hubMove(input: {
  roomId: string;
  sessionId: string;
  x: number;
  y: number;
  facing: Facing;
}): PeerPose | null {
  const room = bucket(input.roomId);
  const peer = room.peers.get(input.sessionId);
  if (!peer) return null;
  peer.x = input.x;
  peer.y = input.y;
  peer.facing = input.facing;
  peer.updatedAt = Date.now();
  peer.lastSeen = Date.now();
  const pose = toPose(peer);
  broadcast(
    input.roomId,
    { type: "peer_move", peer: pose, occupancy: occupancy(room) },
    input.sessionId,
  );
  return pose;
}

export function hubHeartbeat(roomId: string, sessionId: string): void {
  const peer = bucket(roomId).peers.get(sessionId);
  if (peer) peer.lastSeen = Date.now();
}

export function hubLeave(roomId: string, sessionId: string): void {
  const room = bucket(roomId);
  if (!room.peers.has(sessionId)) return;
  room.peers.delete(sessionId);
  room.listeners.delete(sessionId);
  broadcast(roomId, {
    type: "peer_leave",
    sessionId,
    occupancy: occupancy(room),
  });
}

export function hubSubscribe(
  roomId: string,
  sessionId: string,
  listener: Listener,
): () => void {
  const room = bucket(roomId);
  let set = room.listeners.get(sessionId);
  if (!set) {
    set = new Set();
    room.listeners.set(sessionId, set);
  }
  set.add(listener);

  const peers = [...room.peers.values()]
    .filter((peer) => peer.sessionId !== sessionId)
    .map(toPose);
  listener(
    encode({
      type: "snapshot",
      peers,
      occupancy: occupancy(room),
    }),
  );

  return () => {
    set?.delete(listener);
    if (set && set.size === 0) room.listeners.delete(sessionId);
  };
}

export function hubSendSnapshot(roomId: string, sessionId: string): void {
  const room = bucket(roomId);
  const peers = [...room.peers.values()]
    .filter((peer) => peer.sessionId !== sessionId)
    .map(toPose);
  send(roomId, sessionId, {
    type: "snapshot",
    peers,
    occupancy: occupancy(room),
  });
}

export function hubOccupancy(roomId: string): number {
  pruneStale(roomId);
  return occupancy(bucket(roomId));
}
