/** Browser localStorage key for plaintext host token (creator device only). */
export function hostTokenStorageKey(roomId: string): string {
  return `ieum-map-host-token:${roomId}`;
}

export function saveHostToken(roomId: string, token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(hostTokenStorageKey(roomId), token);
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
}
