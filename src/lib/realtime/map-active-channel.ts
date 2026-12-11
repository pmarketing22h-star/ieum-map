/**
 * Phase 3 — map-wide active rooms (one channel).
 * Publisher: room occupants track { roomId } only.
 * Subscriber: map viewers listen without tracking.
 * Failures must never crash MapLibre — callers catch / degrade.
 */

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseAnonClient, hasSupabaseEnv } from "@/lib/supabase/client";
import {
  MAP_ACTIVE_CHANNEL,
  countsFromPresenceState,
  mapPresenceKey,
  newMapPresenceTabId,
  type MapPresenceMeta,
} from "./map-presence";

export type MapActiveCounts = Record<string, number>;

export interface MapActivePublisher {
  disconnect: () => void;
}

export interface MapActiveSubscriber {
  /** True once first snapshot arrived (legend may show “활성 채팅방”). */
  ready: boolean;
  disconnect: () => void;
}

/** Stable tab id for this browser tab (multi-tab duplicate handling). */
function tabId(): string {
  if (typeof window === "undefined") return "ssr";
  const key = "__ieumMapPresenceTabId";
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const next = newMapPresenceTabId();
  sessionStorage.setItem(key, next);
  return next;
}

function createSupabasePublisher(
  roomId: string,
  sessionId: string,
): MapActivePublisher {
  const sb = getSupabaseAnonClient();
  const key = mapPresenceKey(sessionId, tabId());
  const meta: MapPresenceMeta = { roomId };
  let channel: RealtimeChannel | null = null;
  let closed = false;

  channel = sb.channel(MAP_ACTIVE_CHANNEL, {
    config: { presence: { key } },
  });

  void channel.subscribe(async (status) => {
    if (closed || !channel) return;
    if (status === "SUBSCRIBED") {
      try {
        await channel.track(meta);
      } catch (error) {
        console.warn("[ieum-map-active] track failed", error);
      }
    }
  });

  const onPageHide = () => {
    cleanup();
  };
  window.addEventListener("pagehide", onPageHide);

  function cleanup() {
    if (closed) return;
    closed = true;
    window.removeEventListener("pagehide", onPageHide);
    const ch = channel;
    channel = null;
    if (!ch) return;
    void (async () => {
      try {
        await ch.untrack();
      } catch {
        // ignore
      }
      try {
        await sb.removeChannel(ch);
      } catch {
        // ignore
      }
    })();
  }

  return { disconnect: cleanup };
}

function createSsePublisher(
  _roomId: string,
  _sessionId: string,
): MapActivePublisher {
  // SSE occupants already populate hub via /api/rooms/[id]/presence.
  // No extra publish channel needed; map viewers read hubAllOccupancies.
  return { disconnect: () => {} };
}

/** Call when the guest has entered a room (identity set + channel connected). */
export function publishMapPresence(
  roomId: string,
  sessionId: string,
): MapActivePublisher {
  try {
    if (hasSupabaseEnv()) {
      return createSupabasePublisher(roomId, sessionId);
    }
    return createSsePublisher(roomId, sessionId);
  } catch (error) {
    console.warn("[ieum-map-active] publish init failed", error);
    return { disconnect: () => {} };
  }
}

function createSupabaseSubscriber(
  onCounts: (counts: MapActiveCounts) => void,
  onReady: (ready: boolean) => void,
): MapActiveSubscriber {
  const sb = getSupabaseAnonClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;
  let ready = false;

  channel = sb.channel(MAP_ACTIVE_CHANNEL, {
    config: { presence: { key: `viewer:${newMapPresenceTabId()}` } },
  });

  channel.on("presence", { event: "sync" }, () => {
    if (closed || !channel) return;
    try {
      const state = channel.presenceState() as Record<
        string,
        unknown[] | undefined
      >;
      onCounts(countsFromPresenceState(state));
      if (!ready) {
        ready = true;
        onReady(true);
      }
    } catch (error) {
      console.warn("[ieum-map-active] presence sync failed", error);
    }
  });

  void channel.subscribe((status) => {
    if (closed) return;
    if (status === "SUBSCRIBED") {
      // Viewers do not track — subscribe-only so they don't inflate counts.
      if (!ready) {
        // Empty state still counts as live feature for legend.
        try {
          const state = channel?.presenceState() ?? {};
          onCounts(
            countsFromPresenceState(
              state as Record<string, unknown[] | undefined>,
            ),
          );
        } catch {
          onCounts({});
        }
        ready = true;
        onReady(true);
      }
    } else if (
      status === "CHANNEL_ERROR" ||
      status === "TIMED_OUT" ||
      status === "CLOSED"
    ) {
      console.warn("[ieum-map-active] subscriber status", status);
      // Degrade: keep last counts; do not throw.
    }
  });

  return {
    get ready() {
      return ready;
    },
    disconnect() {
      if (closed) return;
      closed = true;
      const ch = channel;
      channel = null;
      if (!ch) return;
      void sb.removeChannel(ch).catch(() => {});
    },
  };
}

function createSseSubscriber(
  onCounts: (counts: MapActiveCounts) => void,
  onReady: (ready: boolean) => void,
): MapActiveSubscriber {
  let closed = false;
  let ready = false;
  const source = new EventSource("/api/map/active");

  source.onmessage = (message) => {
    if (closed) return;
    try {
      const data = JSON.parse(message.data) as {
        type?: string;
        counts?: MapActiveCounts;
      };
      if (data?.type === "occupancy" && data.counts && typeof data.counts === "object") {
        const cleaned: MapActiveCounts = {};
        for (const [id, n] of Object.entries(data.counts)) {
          if (typeof n === "number" && n >= 1) cleaned[id] = n;
        }
        onCounts(cleaned);
        if (!ready) {
          ready = true;
          onReady(true);
        }
      }
    } catch (error) {
      console.warn("[ieum-map-active] SSE parse failed", error);
    }
  };

  source.onerror = () => {
    // EventSource auto-reconnects; do not crash map.
    console.warn("[ieum-map-active] SSE connection issue (will retry)");
  };

  return {
    get ready() {
      return ready;
    },
    disconnect() {
      if (closed) return;
      closed = true;
      source.close();
    },
  };
}

/** Map viewers: subscribe to real presence counts (never mock). */
export function subscribeMapActiveRooms(
  onCounts: (counts: MapActiveCounts) => void,
  onReady: (ready: boolean) => void = () => {},
): MapActiveSubscriber {
  try {
    if (hasSupabaseEnv()) {
      return createSupabaseSubscriber(onCounts, onReady);
    }
    return createSseSubscriber(onCounts, onReady);
  } catch (error) {
    console.warn("[ieum-map-active] subscribe init failed", error);
    onReady(false);
    return {
      ready: false,
      disconnect: () => {},
    };
  }
}
