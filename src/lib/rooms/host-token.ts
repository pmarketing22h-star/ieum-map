/** Browser localStorage key for plaintext host token (creator device only). */
export function hostTokenStorageKey(roomId: string): string {
  return `ieum-map-host-token:${roomId}`;
}

const HOST_ROOMS_SESSION_KEY = "ieum-map-host-rooms-v1";

function readHostRoomHints(): Record<string, true> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(HOST_ROOMS_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, true> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (value === true && typeof id === "string" && id) out[id] = true;
    }
    return out;
  } catch {
    return {};
  }
}

function writeHostRoomHints(hints: Record<string, true>): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(HOST_ROOMS_SESSION_KEY, JSON.stringify(hints));
  } catch {
    // quota / private mode
  }
}

/** Same-tab hint only — never authorization. Requires matching localStorage token to act. */
export function markHostRoomHint(roomId: string): void {
  if (!roomId) return;
  const hints = readHostRoomHints();
  if (hints[roomId]) return;
  hints[roomId] = true;
  writeHostRoomHints(hints);
}

export function clearHostRoomHint(roomId: string): void {
  if (!roomId) return;
  const hints = readHostRoomHints();
  if (!hints[roomId]) return;
  delete hints[roomId];
  writeHostRoomHints(hints);
}

export function listHostRoomHints(): string[] {
  return Object.keys(readHostRoomHints());
}

export function hasHostRoomHint(roomId: string): boolean {
  return Boolean(readHostRoomHints()[roomId]);
}

export function saveHostToken(roomId: string, token: string): void {
  if (typeof window === "undefined") return;
  if (!roomId || !token.trim()) return;
  try {
    window.localStorage.setItem(hostTokenStorageKey(roomId), token.trim());
    markHostRoomHint(roomId);
  } catch {
    // quota / private mode
  }
}

export function getHostToken(roomId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(hostTokenStorageKey(roomId))?.trim() || null;
  } catch {
    return null;
  }
}

export function hasHostToken(roomId: string): boolean {
  return Boolean(getHostToken(roomId));
}

export function clearHostToken(roomId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(hostTokenStorageKey(roomId));
  } catch {
    // ignore
  }
  clearHostRoomHint(roomId);
}
