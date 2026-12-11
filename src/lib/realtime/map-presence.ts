/**
 * Phase 3 — map-wide active-room presence (one channel, not per-room).
 * Public meta is { roomId } only — no email/phone/IP/GPS/hostToken/nickname.
 */

export const MAP_ACTIVE_CHANNEL = "ieum-map-active";

export interface MapPresenceMeta {
  /** Public presence payload — room id only (no email/phone/IP/GPS/hostToken). */
  roomId: string;
}

/** Presence key: session + tab so multi-tab does not ghost-clear siblings. */
export function mapPresenceKey(sessionId: string, tabId: string): string {
  return `${sessionId}:${tabId}`;
}

export function parseMapPresenceKey(
  key: string,
): { sessionId: string; tabId: string } | null {
  const idx = key.indexOf(":");
  if (idx <= 0 || idx === key.length - 1) return null;
  return { sessionId: key.slice(0, idx), tabId: key.slice(idx + 1) };
}

/** Count unique sessionIds per roomId from Supabase presenceState(). */
export function countsFromPresenceState(
  state: Record<string, unknown[] | undefined>,
): Record<string, number> {
  const sessionsByRoom = new Map<string, Set<string>>();
  for (const [key, metas] of Object.entries(state)) {
    const parsed = parseMapPresenceKey(key);
    const sessionId = parsed?.sessionId ?? key;
    if (!Array.isArray(metas) || metas.length === 0) continue;
    const meta = metas[0] as Partial<MapPresenceMeta>;
    const roomId = typeof meta.roomId === "string" ? meta.roomId : "";
    if (!roomId) continue;
    let set = sessionsByRoom.get(roomId);
    if (!set) {
      set = new Set();
      sessionsByRoom.set(roomId, set);
    }
    set.add(sessionId);
  }
  const out: Record<string, number> = {};
  for (const [roomId, set] of sessionsByRoom) {
    if (set.size > 0) out[roomId] = set.size;
  }
  return out;
}

export function newMapPresenceTabId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().slice(0, 8);
  }
  return `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}
