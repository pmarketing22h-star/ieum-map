import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import type { GuestIdentity } from "@/lib/guest/identity";
import type {
  ChatMessage,
  LocalPose,
  PeerPose,
  RoomSyncChannel,
  RoomSyncEvent,
} from "./types";
import { sanitizeChatBody } from "./types";

function client() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
  );
}

export function createSupabaseRoomChannel(
  roomId: string,
  identity: GuestIdentity,
  spawn: LocalPose,
): RoomSyncChannel {
  const handlers = new Set<(event: RoomSyncEvent) => void>();
  const peers = new Map<string, PeerPose>();
  let messages: ChatMessage[] = [];
  let channel: RealtimeChannel | null = null;
  let closed = false;
  let lastSent = 0;
  let lastPose = { ...spawn };

  function occupancy() {
    return peers.size + 1;
  }

  function emit(event: RoomSyncEvent) {
    for (const handler of handlers) handler(event);
  }

  function rememberChat(message: ChatMessage) {
    if (messages.some((item) => item.id === message.id)) return false;
    messages = [...messages, message].slice(-40);
    return true;
  }

  function upsertPeer(peer: PeerPose, kind: "join" | "move") {
    const existed = peers.has(peer.sessionId);
    peers.set(peer.sessionId, peer);
    emit({
      type: kind === "join" || !existed ? "peer_join" : "peer_move",
      peer,
      occupancy: occupancy(),
    });
  }

  const sb = client();
  channel = sb.channel(`room-sync:${roomId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: identity.sessionId },
    },
  });

  channel
    .on("broadcast", { event: "move" }, ({ payload }) => {
      const peer = payload as PeerPose;
      if (!peer?.sessionId || peer.sessionId === identity.sessionId) return;
      upsertPeer({ ...peer, updatedAt: Date.now() }, "move");
    })
    .on("broadcast", { event: "hello" }, ({ payload }) => {
      const peer = payload as PeerPose;
      if (!peer?.sessionId || peer.sessionId === identity.sessionId) return;
      upsertPeer({ ...peer, updatedAt: Date.now() }, "join");
      void channel?.send({
        type: "broadcast",
        event: "hello",
        payload: {
          sessionId: identity.sessionId,
          nickname: identity.nickname,
          avatarId: identity.avatarId,
          x: lastPose.x,
          y: lastPose.y,
          facing: lastPose.facing,
          updatedAt: Date.now(),
        } satisfies PeerPose,
      });
      if (messages.length) {
        void channel?.send({
          type: "broadcast",
          event: "chat_history",
          payload: { messages: messages.slice() },
        });
      }
    })
    .on("broadcast", { event: "bye" }, ({ payload }) => {
      const sessionId = (payload as { sessionId?: string })?.sessionId;
      if (!sessionId || sessionId === identity.sessionId) return;
      peers.delete(sessionId);
      emit({ type: "peer_leave", sessionId, occupancy: occupancy() });
    })
    .on("broadcast", { event: "chat" }, ({ payload }) => {
      const message = payload as ChatMessage;
      if (!message?.id || !message.body) return;
      if (rememberChat(message)) {
        emit({ type: "chat", message });
      }
    })
    .on("broadcast", { event: "chat_history" }, ({ payload }) => {
      const incoming = (payload as { messages?: ChatMessage[] })?.messages ?? [];
      let changed = false;
      for (const message of incoming) {
        if (message?.id && rememberChat(message)) changed = true;
      }
      if (changed) {
        emit({
          type: "snapshot",
          peers: [...peers.values()],
          occupancy: occupancy(),
          messages: messages.slice(),
        });
      }
    })
    .on("presence", { event: "sync" }, () => {
      const state = channel?.presenceState() ?? {};
      const liveIds = new Set<string>();
      for (const [key, metas] of Object.entries(state)) {
        if (key === identity.sessionId) continue;
        liveIds.add(key);
        const meta = (metas as unknown as PeerPose[])[0];
        if (!meta) continue;
        if (!peers.has(key)) {
          upsertPeer(
            {
              sessionId: key,
              nickname: meta.nickname,
              avatarId: meta.avatarId,
              x: meta.x,
              y: meta.y,
              facing: meta.facing ?? 1,
              updatedAt: Date.now(),
            },
            "join",
          );
        }
      }
      for (const id of [...peers.keys()]) {
        if (!liveIds.has(id)) {
          peers.delete(id);
          emit({
            type: "peer_leave",
            sessionId: id,
            occupancy: occupancy(),
          });
        }
      }
    });

  void channel.subscribe(async (status) => {
    if (status !== "SUBSCRIBED" || !channel) return;
    const self: PeerPose = {
      sessionId: identity.sessionId,
      nickname: identity.nickname,
      avatarId: identity.avatarId,
      x: spawn.x,
      y: spawn.y,
      facing: spawn.facing,
      updatedAt: Date.now(),
    };
    await channel.track(self);
    await channel.send({ type: "broadcast", event: "hello", payload: self });
    emit({
      type: "snapshot",
      peers: [...peers.values()],
      occupancy: occupancy(),
      messages: messages.slice(),
    });
  });

  return {
    transport: "supabase",
    publishMove(pose) {
      if (closed || !channel) return;
      const now = performance.now();
      const moved =
        Math.abs(pose.x - lastPose.x) > 0.5 ||
        Math.abs(pose.y - lastPose.y) > 0.5 ||
        pose.facing !== lastPose.facing;
      if (!moved || now - lastSent < 50) return;
      lastSent = now;
      lastPose = { ...pose };
      const peer: PeerPose = {
        sessionId: identity.sessionId,
        nickname: identity.nickname,
        avatarId: identity.avatarId,
        ...pose,
        updatedAt: Date.now(),
      };
      void channel.send({ type: "broadcast", event: "move", payload: peer });
    },
    async publishChat(raw) {
      if (closed || !channel) return false;
      const body = sanitizeChatBody(raw);
      if (!body) return false;
      const message: ChatMessage = {
        id:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `msg-${Date.now()}`,
        sessionId: identity.sessionId,
        nickname: identity.nickname,
        body,
        createdAt: Date.now(),
      };
      rememberChat(message);
      emit({ type: "chat", message });
      await channel.send({ type: "broadcast", event: "chat", payload: message });
      return true;
    },
    subscribe(handler) {
      handlers.add(handler);
      handler({
        type: "snapshot",
        peers: [...peers.values()],
        occupancy: occupancy(),
        messages: messages.slice(),
      });
      return () => handlers.delete(handler);
    },
    async disconnect() {
      if (closed) return;
      closed = true;
      if (channel) {
        try {
          await channel.send({
            type: "broadcast",
            event: "bye",
            payload: { sessionId: identity.sessionId },
          });
        } catch {
          // ignore
        }
        await sb.removeChannel(channel);
        channel = null;
      }
    },
  };
}
