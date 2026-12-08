import { rememberChatMessage } from "@/lib/chat/chat-dedupe";
import { postRoomChat } from "@/lib/chat/client";
import { stripOpenChatMessage } from "@/lib/auth/presence-trust";
import type { GuestIdentity } from "@/lib/guest/identity";
import type {
  ChatMessage,
  LocalPose,
  PeerPose,
  RoomSyncChannel,
  RoomSyncEvent,
} from "./types";

export function createSseRoomChannel(
  roomId: string,
  identity: GuestIdentity,
  spawn: LocalPose,
): RoomSyncChannel {
  const handlers = new Set<(event: RoomSyncEvent) => void>();
  const peers = new Map<string, PeerPose>();
  let messages: ChatMessage[] = [];
  let occupancy = 1;
  let closed = false;
  let lastSent = 0;
  let lastPose = { ...spawn };
  let sawServerEvent = false;

  const params = new URLSearchParams({
    sessionId: identity.sessionId,
    nickname: identity.nickname,
    avatarId: identity.avatarId,
    x: String(spawn.x),
    y: String(spawn.y),
    facing: String(spawn.facing),
  });
  if (identity.userId) {
    params.set("userId", identity.userId);
  }
  // Compact avatar_json for SSE join (hub stores; peers also refresh via profiles_public).
  if (identity.avatar) {
    try {
      params.set("avatarJson", JSON.stringify(identity.avatar));
    } catch {
      // ignore
    }
  }

  const source = new EventSource(
    `/api/rooms/${encodeURIComponent(roomId)}/presence?${params}`,
  );

  function apply(event: RoomSyncEvent) {
    sawServerEvent = true;
    if (event.type === "snapshot") {
      peers.clear();
      for (const peer of event.peers) peers.set(peer.sessionId, peer);
      occupancy = event.occupancy;
      const safe = event.messages.map(stripOpenChatMessage);
      event.messages = safe;
      messages = safe.slice();
    } else if (event.type === "peer_join" || event.type === "peer_move") {
      peers.set(event.peer.sessionId, event.peer);
      occupancy = event.occupancy;
    } else if (event.type === "peer_leave") {
      peers.delete(event.sessionId);
      occupancy = event.occupancy;
    } else if (event.type === "chat") {
      const message = stripOpenChatMessage(event.message);
      const { messages: next, result } = rememberChatMessage(
        messages,
        message,
      );
      messages = next;
      // If ignored (e.g. open after server self), keep higher-trust copy on event.
      if (result === "ignored") {
        const kept = messages.find((m) => m.id === message.id);
        event.message = kept ?? message;
      } else {
        event.message = message;
      }
    } else if (event.type === "room_closed") {
      // Handled by RoomExperience — leave peer state as-is until disconnect.
    }
  }

  function emit(event: RoomSyncEvent) {
    apply(event);
    for (const handler of handlers) handler(event);
  }

  source.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data) as RoomSyncEvent;
      emit(event);
    } catch {
      // ignore malformed
    }
  };

  const heartbeat = window.setInterval(() => {
    if (closed) return;
    void post("heartbeat");
  }, 5000);

  async function post(action: string, extra: Record<string, unknown> = {}) {
    const res = await fetch(
      `/api/rooms/${encodeURIComponent(roomId)}/presence`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          sessionId: identity.sessionId,
          ...extra,
        }),
        keepalive: true,
      },
    );
    return res;
  }

  function leaveBeacon() {
    const body = JSON.stringify({
      action: "leave",
      sessionId: identity.sessionId,
    });
    const url = `/api/rooms/${encodeURIComponent(roomId)}/presence`;
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    }
  }

  const onPageHide = () => {
    if (closed) return;
    closed = true;
    window.clearInterval(heartbeat);
    source.close();
    leaveBeacon();
  };
  window.addEventListener("pagehide", onPageHide);

  return {
    transport: "sse",
    publishMove(pose) {
      if (closed) return;
      const now = performance.now();
      const moved =
        Math.abs(pose.x - lastPose.x) > 0.5 ||
        Math.abs(pose.y - lastPose.y) > 0.5 ||
        pose.facing !== lastPose.facing;
      if (!moved || now - lastSent < 50) return;
      lastSent = now;
      lastPose = { ...pose };
      void post("move", { ...pose });
    },
    async publishChat(raw) {
      if (closed) {
        return { ok: false as const, error: "연결이 끊어졌어요." };
      }
      // B2: same server-verified API as Supabase transport (hub fanout inside).
      const result = await postRoomChat({
        roomId,
        sessionId: identity.sessionId,
        body: raw,
        nickname: identity.nickname,
        asMember: Boolean(identity.userId),
      });
      if (!result.ok) return result;
      const message = result.message;
      const remembered = rememberChatMessage(messages, message);
      messages = remembered.messages;
      if (
        remembered.result === "added" ||
        remembered.result === "upgraded"
      ) {
        for (const handler of handlers) {
          handler({ type: "chat", message });
        }
      }
      return result;
    },
    subscribe(handler) {
      handlers.add(handler);
      if (sawServerEvent) {
        handler({
          type: "snapshot",
          peers: [...peers.values()],
          occupancy,
          messages: messages.slice(),
        });
      }
      return () => handlers.delete(handler);
    },
    async disconnect() {
      if (closed) return;
      closed = true;
      window.clearInterval(heartbeat);
      window.removeEventListener("pagehide", onPageHide);
      source.close();
      try {
        await post("leave");
      } catch {
        leaveBeacon();
      }
    },
  };
}
