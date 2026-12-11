/**
 * Phase 5.5.1 — never trust unauthenticated Realtime `room_closed`.
 * Confirm via GET /api/rooms/:id → 404 before clearing hostToken / kick.
 * Network / 5xx / timeout = uncertain (not deleted).
 */

export type RoomGoneVerdict = "gone" | "exists" | "uncertain";

const DEFAULT_TIMEOUT_MS = 4_000;
const THROTTLE_MS = 1_500;

const inflight = new Map<string, Promise<RoomGoneVerdict>>();
const lastStartedAt = new Map<string, number>();
const lastVerdict = new Map<string, RoomGoneVerdict>();

async function fetchRoomGoneOnce(
  roomId: string,
  timeoutMs: number,
): Promise<RoomGoneVerdict> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    if (res.status === 404) return "gone";
    if (res.ok) return "exists";
    return "uncertain";
  } catch {
    return "uncertain";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Deduped + throttled server check. Concurrent callers share one request.
 * Within THROTTLE_MS, returns the last completed verdict for that roomId
 * (or joins the in-flight request).
 */
export function verifyRoomGone(
  roomId: string,
  opts?: { timeoutMs?: number; force?: boolean },
): Promise<RoomGoneVerdict> {
  const id = roomId.trim();
  if (!id) return Promise.resolve("uncertain");

  // force: skip throttle + do not join a pre-delete inflight "exists" verdict
  // (host delete confirm must re-GET after DELETE returns).
  if (!opts?.force) {
    const existing = inflight.get(id);
    if (existing) return existing;

    const now = Date.now();
    const prevAt = lastStartedAt.get(id) ?? 0;
    if (now - prevAt < THROTTLE_MS) {
      const cached = lastVerdict.get(id);
      if (cached) return Promise.resolve(cached);
    }
  }

  lastStartedAt.set(id, Date.now());
  const pending = fetchRoomGoneOnce(id, opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    .then((verdict) => {
      lastVerdict.set(id, verdict);
      return verdict;
    })
    .finally(() => {
      // Only clear if we are still the active inflight for this id.
      if (inflight.get(id) === pending) inflight.delete(id);
    });
  inflight.set(id, pending);
  return pending;
}

/** Test / logout hygiene — drop throttle caches. */
export function resetRoomGoneVerifyState(): void {
  inflight.clear();
  lastStartedAt.clear();
  lastVerdict.clear();
}
