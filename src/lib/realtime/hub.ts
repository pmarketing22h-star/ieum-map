import type { AvatarId } from "@/lib/guest/identity";
import {
  MAX_CHAT_HISTORY,
  sanitizeChatBody,
  type ChatMessage,
  type Facing,
  type PeerPose,
} from "./types";

export interface HubPeer extends PeerPose {
  lastSeen: number;
}

type Listener = (chunk: string) => void;
type MapOccupancyListener = (counts: Record<string, number>) => void;

interface RoomBucket {
  peers: Map<string, HubPeer>;
  listeners: Map<string, Set<Listener>>;
  messages: ChatMessage[];
}

const STALE_MS = 12_000;

declare global {
  // eslint-disable-next-line no-var
  var __ieumPresenceHub: Map<string, RoomBucket> | undefined;
  // eslint-disable-next-line no-var
  var __ieumMapOccupancyListeners: Set<MapOccupancyListener> | undefined;
}

function store(): Map<string, RoomBucket> {
  if (!globalThis.__ieumPresenceHub) {
    globalThis.__ieumPresenceHub = new Map();
  }
  return globalThis.__ieumPresenceHub;
}

function mapListeners(): Set<MapOccupancyListener> {
  if (!globalThis.__ieumMapOccupancyListeners) {
    globalThis.__ieumMapOccupancyListeners = new Set();
  }
  return globalThis.__ieumMapOccupancyListeners;
}

function notifyMapOccupancy(): void {
  const counts = hubAllOccupancies();
  for (const listener of mapListeners()) {
    try {
      listener(counts);
    } catch {
      // ignore subscriber errors
    }
  }
}

function bucket(roomId: string): RoomBucket {
  const rooms = store();
  let room = rooms.get(roomId);
  if (!room) {
    room = { peers: new Map(), listeners: new Map(), messages: [] };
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
    userId: peer.userId ?? null,
    avatar: peer.avatar ?? null,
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

export function pruneStale(roomId: string): void {
  const room = bucket(roomId);
  const now = Date.now();
  let changed = false;
  for (const [sessionId, peer] of room.peers) {
    if (now - peer.lastSeen > STALE_MS) {
      room.peers.delete(sessionId);
      room.listeners.delete(sessionId);
      broadcast(roomId, {
        type: "peer_leave",
        sessionId,
        occupancy: occupancy(room),
      });
      changed = true;
    }
  }
  if (changed) notifyMapOccupancy();
}

export function hubJoin(input: {
  roomId: string;
  sessionId: string;
  nickname: string;
  avatarId: AvatarId;
  userId?: string | null;
  avatar?: PeerPose["avatar"];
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
    userId: input.userId ?? null,
    avatar: input.avatar ?? null,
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
  notifyMapOccupancy();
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

export function hubChat(input: {
  roomId: string;
  sessionId: string;
  body: string;
}): ChatMessage | null {
  const room = bucket(input.roomId);
  const peer = room.peers.get(input.sessionId);
  if (!peer) return null;
  const body = sanitizeChatBody(input.body);
  if (!body) return null;
  peer.lastSeen = Date.now();
  // Open hub path — never stamp member identity (B1/B2). Prefer POST /chat.
  const message: ChatMessage = {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    sessionId: peer.sessionId,
    nickname: peer.nickname,
    body,
    createdAt: Date.now(),
    userId: null,
    avatar: null,
    displayTier: "guest",
    serverVerified: false,
    trustSource: "open",
  };
  room.messages.push(message);
  if (room.messages.length > MAX_CHAT_HISTORY) {
    room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY);
  }
  broadcast(input.roomId, { type: "chat", message });
  return message;
}

/**
 * Phase 5.5.4 B2 / B2.2 F — fan out server-persisted chat to SSE peers only.
 * Call site: POST /api/rooms/:id/chat after durable persist (never client presence).
 * Strips member stamps; body/nick are server-minted. Open Realtime broadcast
 * must not use this path for peer display (signal→DB instead).
 */
export function hubPublishChatFanout(
  roomId: string,
  message: ChatMessage,
): void {
  const room = bucket(roomId);
  const open: ChatMessage = {
    id: message.id,
    sessionId: message.sessionId,
    nickname: message.nickname,
    body: message.body,
    createdAt: message.createdAt,
    userId: null,
    avatar: null,
    displayTier: "guest",
    serverVerified: false,
    trustSource: "open",
  };
  if (!room.messages.some((m) => m.id === open.id)) {
    room.messages.push(open);
    if (room.messages.length > MAX_CHAT_HISTORY) {
      room.messages.splice(0, room.messages.length - MAX_CHAT_HISTORY);
    }
  }
  broadcast(roomId, { type: "chat", message: open });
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
  notifyMapOccupancy();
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
      messages: room.messages.slice(),
    }),
  );

  return () => {
    set?.delete(listener);
    if (set && set.size === 0) room.listeners.delete(sessionId);
  };
}

export function hubOccupancy(roomId: string): number {
  pruneStale(roomId);
  return occupancy(bucket(roomId));
}

/**
 * Phase 3 map hub (SSE path): all rooms with real in-memory presence ≥ 1.
 * No mock occupantCount — empty object when nobody is joined on this instance.
 */
export function hubAllOccupancies(): Record<string, number> {
  const rooms = store();
  const out: Record<string, number> = {};
  for (const roomId of [...rooms.keys()]) {
    const room = rooms.get(roomId);
    if (!room) continue;
    const now = Date.now();
    for (const [sessionId, peer] of room.peers) {
      if (now - peer.lastSeen > STALE_MS) {
        room.peers.delete(sessionId);
        room.listeners.delete(sessionId);
      }
    }
    const n = occupancy(room);
    if (n > 0) out[roomId] = n;
    else if (room.listeners.size === 0 && room.messages.length === 0) {
      rooms.delete(roomId);
    }
  }
  return out;
}

/** Map viewers (SSE path) subscribe to occupancy snapshots. */
export function hubSubscribeMapOccupancy(
  listener: MapOccupancyListener,
): () => void {
  mapListeners().add(listener);
  listener(hubAllOccupancies());
  return () => {
    mapListeners().delete(listener);
  };
}

/** Broadcast room_closed and drop the in-memory bucket (SSE path). */
export function hubCloseRoom(roomId: string): void {
  const rooms = store();
  const room = rooms.get(roomId);
  if (!room) return;
  const chunk = encode({ type: "room_closed", roomId });
  for (const set of room.listeners.values()) {
    for (const listener of set) listener(chunk);
  }
  rooms.delete(roomId);
  notifyMapOccupancy();
}
