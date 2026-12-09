/**
 * Phase 5.5.4 B3-0 — join-ticket constants (fail-closed crypto foundation).
 *
 * Not wired into room enter / presence / chat yet.
 * HMAC alone is NOT full replay defense — see ticket.ts module docs.
 */

/** Wire / claim schema version. Unknown versions must reject. */
export const JOIN_TICKET_VERSION = 1 as const;

/**
 * Absolute ticket lifetime (seconds). Design: ~2h.
 * After exp the bearer must re-enter (B3-1+); crypto rejects earlier.
 */
export const JOIN_TICKET_TTL_SEC = 2 * 60 * 60;

/**
 * Clock skew allowance when checking exp (seconds).
 * Accept tickets up to this many seconds past exp wall-clock.
 */
export const JOIN_TICKET_CLOCK_SKEW_SEC = 30;

/**
 * Future presence_sessions soft TTL (seconds) — design continuity for B3-2/B3-4.
 * Refreshed by heartbeat; NOT enforced by HMAC crypto alone.
 */
export const PRESENCE_SESSION_SOFT_TTL_SEC = 60;

/**
 * Recommended client heartbeat interval (seconds) while in-room.
 * ~3 heartbeats per soft TTL keeps the row alive across one missed beat.
 */
export const PRESENCE_HEARTBEAT_INTERVAL_SEC = 20;

/** Env var name — server-only. Never NEXT_PUBLIC_*. */
export const IEUM_JOIN_SECRET_ENV = "IEUM_JOIN_SECRET";

/** Minimum decoded secret length (bytes) we accept. */
export const JOIN_SECRET_MIN_BYTES = 32;
