/**
 * Host delete capability tokens (plaintext, creator device only).
 * Phase 5.5.1 — scoped per member uid vs guest so logout does not transfer
 * manage rights to another account/guest. Same member re-login restores
 * own scoped tokens. Guest room manage stays on guest keys.
 */

export type HostTokenOwner =
  | { kind: "guest" }
  | { kind: "member"; userId: string };

let activeOwner: HostTokenOwner = { kind: "guest" };
const ownerListeners = new Set<() => void>();

function notifyOwnerListeners(): void {
  for (const listener of ownerListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

/** AuthProvider sets this on session change / logout. */
export function setHostTokenOwner(owner: HostTokenOwner): void {
  const nextUserId =
    owner.kind === "member" ? owner.userId.trim() : "";
  const prevUserId =
    activeOwner.kind === "member" ? activeOwner.userId : "";
  const same =
    owner.kind === activeOwner.kind &&
    (owner.kind === "guest" || nextUserId === prevUserId);
  if (same) return;
  activeOwner =
    owner.kind === "member" && nextUserId
      ? { kind: "member", userId: nextUserId }
      : { kind: "guest" };
  notifyOwnerListeners();
}

export function getHostTokenOwner(): HostTokenOwner {
  return activeOwner;
}

export function subscribeHostTokenOwner(listener: () => void): () => void {
  ownerListeners.add(listener);
  return () => {
    ownerListeners.delete(listener);
  };
}

/** Legacy unscoped key (pre-5.5.1). */
export function legacyHostTokenStorageKey(roomId: string): string {
  return `ieum-map-host-token:${roomId}`;
}

export function hostTokenStorageKey(
  roomId: string,
  owner: HostTokenOwner = activeOwner,
): string {
  if (owner.kind === "member") {
    return `ieum-map-host-token:m:${owner.userId}:${roomId}`;
  }
  return `ieum-map-host-token:g:${roomId}`;
}

function hintsSessionKey(owner: HostTokenOwner = activeOwner): string {
  if (owner.kind === "member") {
    return `ieum-map-host-rooms-v1:m:${owner.userId}`;
  }
  return "ieum-map-host-rooms-v1:g";
}

const LEGACY_HINTS_SESSION_KEY = "ieum-map-host-rooms-v1";

function readHostRoomHints(owner: HostTokenOwner = activeOwner): Record<string, true> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(hintsSessionKey(owner));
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

function writeHostRoomHints(
  hints: Record<string, true>,
  owner: HostTokenOwner = activeOwner,
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      hintsSessionKey(owner),
      JSON.stringify(hints),
    );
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

function readScopedToken(
  roomId: string,
  owner: HostTokenOwner,
): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      window.localStorage.getItem(hostTokenStorageKey(roomId, owner))?.trim() ||
      null
    );
  } catch {
    return null;
  }
}

function readLegacyToken(roomId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      window.localStorage.getItem(legacyHostTokenStorageKey(roomId))?.trim() ||
      null
    );
  } catch {
    return null;
  }
}

function removeLegacyToken(roomId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(legacyHostTokenStorageKey(roomId));
  } catch {
    // ignore
  }
  try {
    const raw = window.sessionStorage.getItem(LEGACY_HINTS_SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === "object" && roomId in parsed) {
      delete parsed[roomId];
      window.sessionStorage.setItem(
        LEGACY_HINTS_SESSION_KEY,
        JSON.stringify(parsed),
      );
    }
  } catch {
    // ignore
  }
}

/**
 * Claim a pre-5.5.1 unscoped token into the *current member* scope only.
 * Guests never claim legacy tokens (would transfer member manage → guest).
 */
function migrateLegacyForMember(
  roomId: string,
  owner: Extract<HostTokenOwner, { kind: "member" }>,
): string | null {
  const legacy = readLegacyToken(roomId);
  if (!legacy) return null;
  try {
    window.localStorage.setItem(
      hostTokenStorageKey(roomId, owner),
      legacy,
    );
  } catch {
    return legacy;
  }
  removeLegacyToken(roomId);
  markHostRoomHint(roomId);
  return legacy;
}

/**
 * Persist plaintext host token for the active owner (or an explicit owner).
 * Pass `owner` on create so a mid-hydrate guest default cannot mis-scope a
 * member-created room (delete button would vanish after Auth settles / refresh).
 */
export function saveHostToken(
  roomId: string,
  token: string,
  owner: HostTokenOwner = activeOwner,
): void {
  if (typeof window === "undefined") return;
  if (!roomId || !token.trim()) return;
  const scope: HostTokenOwner =
    owner.kind === "member" && owner.userId.trim()
      ? { kind: "member", userId: owner.userId.trim() }
      : { kind: "guest" };
  // Keep active owner in sync when caller scopes explicitly (create path).
  setHostTokenOwner(scope);
  try {
    window.localStorage.setItem(
      hostTokenStorageKey(roomId, scope),
      token.trim(),
    );
    // Drop unscoped legacy so logout cannot leak manage to guest.
    removeLegacyToken(roomId);
    markHostRoomHint(roomId);
    notifyOwnerListeners();
  } catch {
    // quota / private mode
  }
}

export function getHostToken(roomId: string): string | null {
  if (typeof window === "undefined") return null;
  const scoped = readScopedToken(roomId, activeOwner);
  if (scoped) return scoped;
  if (activeOwner.kind === "member") {
    return migrateLegacyForMember(roomId, activeOwner);
  }
  // Guest: do not claim legacy — member tokens must stay unreachable after logout.
  return null;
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
  // Also drop legacy for this room so forged room_closed / delete cannot leave
  // an unscoped capability for the next owner context.
  removeLegacyToken(roomId);
  clearHostRoomHint(roomId);
  notifyOwnerListeners();
}
