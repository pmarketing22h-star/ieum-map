import type { RealtimeChannel } from "@supabase/supabase-js";
import { chatTrustRank, rememberChatMessage } from "@/lib/chat/chat-dedupe";
import { postRoomChat } from "@/lib/chat/client";
import { toChatBroadcastSignal } from "@/lib/chat/mint-message";
import type { GuestIdentity } from "@/lib/guest/identity";
import { getSupabaseAnonClient } from "@/lib/supabase/client";
import { fetchRecentMessages, messageRowToChatMessage } from "./messages";
import type {
  ChatMessage,
  LocalPose,
  PeerPose,
  RoomSyncChannel,
  RoomSyncEvent,
} from "./types";

const PRESENCE_GRACE_MS = 2500;
const RECOVER_BASE_MS = 800;
const RECOVER_MAX_MS = 10_000;
const AUTO_REJOIN_GRACE_MS = 3200;
const SEND_FAIL_THRESHOLD = 2;
/** Debounce open-broadcast → DB history pull (never display broadcast body). */
const CHAT_DB_REFRESH_MS = 120;

type BroadcastArgs = {
  type: "broadcast";
  event: string;
  payload: unknown;
};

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
  let channelGeneration = 0;
  let subscribed = false;
  let recovering = false;
  let recoverAttempt = 0;
  let consecutiveSendFails = 0;
  let presenceGraceUntil = 0;
  let everSubscribed = false;
  let recoverTimer: ReturnType<typeof setTimeout> | null = null;
  let autoRejoinTimer: ReturnType<typeof setTimeout> | null = null;
  let chatDbRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  let chatDbRefreshInFlight = false;
  const sb = getSupabaseAnonClient();

  function occupancy() {
    return peers.size + 1;
  }

  function emit(event: RoomSyncEvent) {
    for (const handler of handlers) handler(event);
  }

  /** Dedupe/upgrade by server id — open first must not block later verified DB. */
  function rememberChat(message: ChatMessage): boolean {
    const { messages: next, result } = rememberChatMessage(messages, message);
    messages = next;
    return result === "added" || result === "upgraded";
  }

  /**
   * B2.2 F — open Realtime chat broadcast is NOT display content.
   * Pull durable rows (history / post-INSERT) and emit only DB-trusted messages.
   */
  function scheduleChatDbRefresh(reason: string) {
    if (closed) return;
    if (chatDbRefreshTimer != null) clearTimeout(chatDbRefreshTimer);
    chatDbRefreshTimer = setTimeout(() => {
      chatDbRefreshTimer = null;
      void pullTrustedChatHistory(reason);
    }, CHAT_DB_REFRESH_MS);
  }

  async function pullTrustedChatHistory(reason: string) {
    if (closed || chatDbRefreshInFlight) {
      if (!closed) scheduleChatDbRefresh(`retry:${reason}`);
      return;
    }
    chatDbRefreshInFlight = true;
    try {
      const latest = await fetchRecentMessages(roomId);
      if (closed) return;
      for (const message of latest) {
        if (rememberChat(message)) {
          emit({ type: "chat", message });
        }
      }
    } catch (error) {
      console.warn(`[ieum-realtime] chat DB refresh failed (${reason})`, error);
    } finally {
      chatDbRefreshInFlight = false;
    }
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

  function selfPose(): PeerPose {
    return {
      sessionId: identity.sessionId,
      nickname: identity.nickname,
      avatarId: identity.avatarId,
      userId: identity.userId ?? null,
      avatar: identity.avatar ?? null,
      x: lastPose.x,
      y: lastPose.y,
      facing: lastPose.facing,
      updatedAt: Date.now(),
    };
  }

  function clearRecoverTimers() {
    if (recoverTimer != null) {
      clearTimeout(recoverTimer);
      recoverTimer = null;
    }
    if (autoRejoinTimer != null) {
      clearTimeout(autoRejoinTimer);
      autoRejoinTimer = null;
    }
  }

  function scheduleHardRecover(reason: string) {
    if (closed || recovering) return;
    clearRecoverTimers();
    const delay = Math.min(
      RECOVER_MAX_MS,
      RECOVER_BASE_MS * 2 ** Math.min(recoverAttempt, 4),
    );
    recoverAttempt += 1;
    console.warn(
      `[ieum-realtime] schedule hard recover (${reason}) in ${delay}ms`,
    );
    recoverTimer = setTimeout(() => {
      void hardRecover(reason);
    }, delay);
  }

  async function hardRecover(reason: string) {
    if (closed || recovering) return;
    recovering = true;
    subscribed = false;
    try {
      console.warn(`[ieum-realtime] hard recover: ${reason}`);
      const old = channel;
      channel = null;
      if (old) {
        try {
          await sb.removeChannel(old);
        } catch (error) {
          console.warn("[ieum-realtime] removeChannel during recover", error);
        }
      }
      if (closed) return;
      startChannel();
    } finally {
      recovering = false;
    }
  }

  async function safeSend(args: BroadcastArgs): Promise<boolean> {
    if (closed || !channel) return false;
    try {
      const result = await channel.send(args);
      if (result === "ok") {
        consecutiveSendFails = 0;
        return true;
      }
      consecutiveSendFails += 1;
      console.warn(
        `[ieum-realtime] send failed event=${args.event} result=${String(result)} fails=${consecutiveSendFails}`,
      );
      if (
        consecutiveSendFails >= SEND_FAIL_THRESHOLD ||
        result === "timed out" ||
        !subscribed
      ) {
        scheduleHardRecover(`send:${args.event}:${String(result)}`);
      }
      return false;
    } catch (error) {
      consecutiveSendFails += 1;
      console.warn("[ieum-realtime] send exception", args.event, error);
      scheduleHardRecover(`send-exception:${args.event}`);
      return false;
    }
  }

  async function onSubscribed(generation: number) {
    if (closed || !channel || generation !== channelGeneration) return;

    subscribed = true;
    const isReconnect = everSubscribed;
    everSubscribed = true;
    recoverAttempt = 0;
    consecutiveSendFails = 0;
    clearRecoverTimers();
    presenceGraceUntil = Date.now() + PRESENCE_GRACE_MS;
    console.info(
      `[ieum-realtime] ${isReconnect ? "re-subscribed" : "subscribed"} generation=${generation}`,
    );

    try {
      messages = await fetchRecentMessages(roomId);
    } catch (error) {
      console.error("Failed to load chat history", error);
      // Keep prior messages on reconnect fetch failure so the dock doesn't blank.
      if (!isReconnect) {
        messages = [];
      }
    }

    if (closed || !channel || generation !== channelGeneration) return;

    const self = selfPose();
    try {
      await channel.track(self);
      await safeSend({
        type: "broadcast",
        event: "hello",
        payload: self,
      });
    } catch (error) {
      console.error("[ieum-realtime] track/hello after subscribe failed", error);
      scheduleHardRecover("track-hello");
      return;
    }

    if (closed || generation !== channelGeneration) return;

    emit({
      type: "snapshot",
      peers: [...peers.values()],
      occupancy: occupancy(),
      messages: messages.slice(),
    });
  }

  function handleStatus(
    generation: number,
    status: string,
    err?: Error | null,
  ) {
    if (closed || generation !== channelGeneration) return;

    if (status === "SUBSCRIBED") {
      void onSubscribed(generation);
      return;
    }

    subscribed = false;
    console.warn("[ieum-realtime] channel status", status, err ?? "");

    if (status === "CLOSED") {
      // Phoenix removes closed channels from the socket — must recreate.
      scheduleHardRecover("CLOSED");
      return;
    }

    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      // Give the library's auto-rejoin a short window before hard recreate.
      if (autoRejoinTimer != null) clearTimeout(autoRejoinTimer);
      autoRejoinTimer = setTimeout(() => {
        if (!closed && !subscribed && generation === channelGeneration) {
          scheduleHardRecover(status);
        }
      }, AUTO_REJOIN_GRACE_MS);
    }
  }

  function bindChannel(ch: RealtimeChannel, generation: number) {
    ch.on("broadcast", { event: "move" }, ({ payload }) => {
      if (generation !== channelGeneration) return;
      const peer = payload as PeerPose;
      if (!peer?.sessionId || peer.sessionId === identity.sessionId) return;
      upsertPeer({ ...peer, updatedAt: Date.now() }, "move");
    })
      .on("broadcast", { event: "hello" }, ({ payload }) => {
        if (generation !== channelGeneration) return;
        const peer = payload as PeerPose;
        if (!peer?.sessionId || peer.sessionId === identity.sessionId) return;
        upsertPeer({ ...peer, updatedAt: Date.now() }, "join");
        void safeSend({
          type: "broadcast",
          event: "hello",
          payload: selfPose(),
        });
      })
      .on("broadcast", { event: "bye" }, ({ payload }) => {
        if (generation !== channelGeneration) return;
        const sessionId = (payload as { sessionId?: string })?.sessionId;
        if (!sessionId || sessionId === identity.sessionId) return;
        peers.delete(sessionId);
        emit({ type: "peer_leave", sessionId, occupancy: occupancy() });
      })
      .on("broadcast", { event: "chat" }, ({ payload }) => {
        if (generation !== channelGeneration) return;
        // B2.2 F: open broadcast is a DB-fetch signal only — never display content
        // (not even as guest). Ignore body/nick/userId/verified/avatar claims.
        const raw = payload as {
          id?: string;
          roomId?: string;
          room_id?: string;
        };
        const signalRoom = (raw?.roomId ?? raw?.room_id)?.trim();
        if (signalRoom && signalRoom !== roomId) return;
        const id = raw?.id?.trim();
        if (id) {
          const existing = messages.find((m) => m.id === id);
          // Already have DB/server copy — no fetch needed.
          if (existing && chatTrustRank(existing) > 0) return;
        }
        scheduleChatDbRefresh(id ? `broadcast:${id}` : "broadcast-chat");
      })
      .on("broadcast", { event: "room_closed" }, ({ payload }) => {
        if (generation !== channelGeneration) return;
        const closedId =
          (payload as { roomId?: string })?.roomId?.trim() || roomId;
        emit({ type: "room_closed", roomId: closedId });
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          if (generation !== channelGeneration) return;
          const row = payload.new as {
            id: string;
            room_id?: string;
            session_id: string;
            nickname: string;
            body: string;
            created_at: string;
            sender_user_id?: string | null;
          };
          if (!row?.id) return;
          // Trusted DB path only — never take broadcast claims.
          // Validate room_id; gate OFF → guest even if sender present.
          const message = messageRowToChatMessage(
            {
              id: row.id,
              room_id: row.room_id,
              session_id: row.session_id,
              nickname: row.nickname,
              body: row.body,
              created_at: row.created_at,
              sender_user_id: row.sender_user_id ?? null,
            },
            roomId,
          );
          if (!message) return;
          if (rememberChat(message)) {
            emit({ type: "chat", message });
          }
        },
      )
      .on("presence", { event: "sync" }, () => {
        if (generation !== channelGeneration) return;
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
                userId: meta.userId ?? null,
                avatar: meta.avatar ?? null,
                x: meta.x,
                y: meta.y,
                facing: meta.facing ?? 1,
                updatedAt: Date.now(),
              },
              "join",
            );
          }
        }

        const inGrace = Date.now() < presenceGraceUntil;
        for (const id of [...peers.keys()]) {
          if (liveIds.has(id)) continue;
          // Avoid wiping every peer when presence is briefly empty after reconnect.
          if (inGrace) continue;
          peers.delete(id);
          emit({
            type: "peer_leave",
            sessionId: id,
            occupancy: occupancy(),
          });
        }
      });

    void ch.subscribe((status, err) => {
      handleStatus(generation, status, err);
    });
  }

  function startChannel() {
    channelGeneration += 1;
    const generation = channelGeneration;
    const ch = sb.channel(`room-sync:${roomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: identity.sessionId },
      },
    });
    channel = ch;
    subscribed = false;
    bindChannel(ch, generation);
  }

  function onVisibilityChange() {
    if (document.visibilityState !== "visible" || closed) return;
    if (!subscribed) {
      scheduleHardRecover("visibility");
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  startChannel();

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
        userId: identity.userId ?? null,
        avatar: identity.avatar ?? null,
        ...pose,
        updatedAt: Date.now(),
      };
      void safeSend({ type: "broadcast", event: "move", payload: peer });
    },
    async publishChat(raw) {
      if (closed) {
        return { ok: false as const, error: "연결이 끊어졌어요." };
      }
      try {
        // B2: server-verified write — ignore client UUID/nick for members.
        const result = await postRoomChat({
          roomId,
          sessionId: identity.sessionId,
          body: raw,
          nickname: identity.nickname,
          asMember: Boolean(identity.userId),
        });
        if (!result.ok) return result;

        const message = result.message;
        // Local API 2xx — trusted display for sender only.
        if (rememberChat(message)) {
          emit({ type: "chat", message });
        }

        // B2.2 F: peers get signal only; display comes from postgres_changes / DB fetch.
        const sent = await safeSend({
          type: "broadcast",
          event: "chat",
          payload: toChatBroadcastSignal(message, roomId),
        });
        if (!sent) {
          console.warn(
            "[ieum-realtime] chat broadcast signal failed; relying on DB/realtime recovery",
          );
        }
        return result;
      } catch (error) {
        console.error(error);
        return {
          ok: false as const,
          error: "메시지를 보내지 못했습니다.",
        };
      }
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
      subscribed = false;
      clearRecoverTimers();
      if (chatDbRefreshTimer != null) {
        clearTimeout(chatDbRefreshTimer);
        chatDbRefreshTimer = null;
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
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
        try {
          await sb.removeChannel(channel);
        } catch {
          // ignore
        }
        channel = null;
      }
    },
  };
}
