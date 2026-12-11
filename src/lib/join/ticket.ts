/**
 * Phase 5.5.4 B3-0 — HMAC-SHA256 join tickets (fail-closed utils only).
 *
 * Wire format: `base64url(jsonPayload).base64url(hmacSha256(payloadBytes))`
 * Capability bearer — payload is not encrypted; integrity + binding only.
 *
 * IMPORTANT — HMAC alone ≠ full replay / occupancy defense:
 * - Crypto rejects forge, expiry, wrong room, bad payload, truncated MAC.
 * - Replay after leave/logout still needs Postgres presence_sessions + atomic
 *   enter/heartbeat/leave checks (SQL 011 / B3-1+). jti denylist in one
 *   Vercel isolate is NOT security SoT across the fleet.
 * - Do NOT use in-process memory as the occupancy or replay source of truth.
 *
 * Not wired into room enter / presence / chat / map yet (B3-0).
 */

import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import {
  JOIN_TICKET_CLOCK_SKEW_SEC,
  JOIN_TICKET_TTL_SEC,
  JOIN_TICKET_VERSION,
} from "./constants";
import { getJoinSecret } from "./secret";

export type JoinTicketKind = "guest" | "member";

/** Logical claims sealed inside the HMAC payload. */
export interface JoinTicketClaims {
  /** Schema version — must equal JOIN_TICKET_VERSION. */
  v: typeof JOIN_TICKET_VERSION;
  roomId: string;
  /** Tab session capability (sessionStorage). */
  sessionId: string;
  kind: JoinTicketKind;
  /**
   * Member Auth UUID when kind=member; null for guests.
   * Guest principal = verified sessionId (occupancy: unique session).
   * Member occupancy (later ledger): unique userId → 1 active / room.
   */
  userId: string | null;
  /** Guest principal id when kind=guest (normally equals sessionId). */
  guestId: string | null;
  /** Issued-at unix seconds. */
  iat: number;
  /** Absolute expiry unix seconds. */
  exp: number;
  /** Unique ticket id (replay window aid — not fleet-global alone). */
  jti: string;
}

export type JoinTicketVerifyReason =
  | "missing_secret"
  | "bad_format"
  | "bad_payload"
  | "bad_version"
  | "bad_mac"
  | "expired"
  | "wrong_room"
  | "wrong_session"
  | "bad_kind"
  | "bad_subject";

export type JoinTicketVerifyResult =
  | { ok: true; claims: JoinTicketClaims }
  | { ok: false; reason: JoinTicketVerifyReason };

export interface MintJoinTicketInput {
  roomId: string;
  sessionId: string;
  kind: JoinTicketKind;
  /** Required when kind=member; ignored (forced null) for guest. */
  userId?: string | null;
  /** Optional guest principal; defaults to sessionId when kind=guest. */
  guestId?: string | null;
  /** Override issued-at (tests). */
  nowSec?: number;
  /** Override TTL seconds (tests). */
  ttlSec?: number;
  /** Override jti (tests). */
  jti?: string;
}

export interface VerifyJoinTicketInput {
  ticket: string;
  /** Required — ticket.roomId must match the API path room. */
  expectedRoomId: string;
  /** Optional — when set, claims.sessionId must match body/query sessionId. */
  expectedSessionId?: string;
  /** Override now (tests). */
  nowSec?: number;
  /** Override skew (tests). */
  skewSec?: number;
}

function b64urlEncode(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function b64urlDecode(s: string): Buffer | null {
  if (!s || /[^A-Za-z0-9_-]/.test(s)) return null;
  const padded = s + "=".repeat((4 - (s.length % 4)) % 4);
  try {
    return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  } catch {
    return null;
  }
}

function isNonEmptyString(v: unknown, max = 128): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
}

function normalizeId(v: string, max = 128): string {
  return v.trim().slice(0, max);
}

function signPayload(payloadB64: string, secret: string): string {
  const mac = createHmac("sha256", secret)
    .update(payloadB64, "utf8")
    .digest();
  return b64urlEncode(mac);
}

function macEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  try {
    return timingSafeEqual(ab, bb);
  } catch {
    return false;
  }
}

function parseClaims(raw: unknown): JoinTicketClaims | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== JOIN_TICKET_VERSION) return null;
  if (!isNonEmptyString(o.roomId, 80)) return null;
  if (!isNonEmptyString(o.sessionId, 80)) return null;
  if (o.kind !== "guest" && o.kind !== "member") return null;
  if (typeof o.iat !== "number" || !Number.isFinite(o.iat)) return null;
  if (typeof o.exp !== "number" || !Number.isFinite(o.exp)) return null;
  if (!isNonEmptyString(o.jti, 64)) return null;

  let userId: string | null = null;
  let guestId: string | null = null;

  if (o.kind === "member") {
    if (!isNonEmptyString(o.userId, 64)) return null;
    userId = normalizeId(o.userId, 64);
    if (o.guestId != null) return null;
  } else {
    if (o.userId != null) return null;
    if (!isNonEmptyString(o.guestId, 80)) return null;
    guestId = normalizeId(o.guestId, 80);
  }

  if (o.exp < o.iat) return null;

  return {
    v: JOIN_TICKET_VERSION,
    roomId: normalizeId(o.roomId, 80),
    sessionId: normalizeId(o.sessionId, 80),
    kind: o.kind,
    userId,
    guestId,
    iat: Math.floor(o.iat),
    exp: Math.floor(o.exp),
    jti: normalizeId(o.jti, 64),
  };
}

/**
 * Mint a join ticket. Fail-closed when secret missing → null.
 * Does not touch DB, rooms, or presence (B3-0).
 */
export function mintJoinTicket(input: MintJoinTicketInput): string | null {
  const secret = getJoinSecret();
  if (!secret) return null;

  const roomId = input.roomId?.trim();
  const sessionId = input.sessionId?.trim();
  if (!roomId || roomId.length > 80) return null;
  if (!sessionId || sessionId.length > 80) return null;
  if (input.kind !== "guest" && input.kind !== "member") return null;

  const nowSec = Math.floor(input.nowSec ?? Date.now() / 1000);
  const ttl = input.ttlSec ?? JOIN_TICKET_TTL_SEC;
  if (!Number.isFinite(ttl) || ttl <= 0) return null;

  let userId: string | null = null;
  let guestId: string | null = null;

  if (input.kind === "member") {
    const uid = input.userId?.trim();
    if (!uid || uid.length > 64) return null;
    userId = uid;
  } else {
    const gid = (input.guestId ?? input.sessionId)?.trim();
    if (!gid || gid.length > 80) return null;
    guestId = gid;
  }

  const claims: JoinTicketClaims = {
    v: JOIN_TICKET_VERSION,
    roomId,
    sessionId,
    kind: input.kind,
    userId,
    guestId,
    iat: nowSec,
    exp: nowSec + Math.floor(ttl),
    jti: input.jti?.trim() || randomBytes(16).toString("base64url"),
  };

  const payloadB64 = b64urlEncode(
    Buffer.from(JSON.stringify(claims), "utf8"),
  );
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

/**
 * Verify a join ticket for a room (and optional session bind).
 * Fail-closed when secret missing. Timing-safe MAC compare.
 */
export function verifyJoinTicket(
  input: VerifyJoinTicketInput,
): JoinTicketVerifyResult {
  const secret = getJoinSecret();
  if (!secret) return { ok: false, reason: "missing_secret" };

  const expectedRoomId = input.expectedRoomId?.trim();
  if (!expectedRoomId) return { ok: false, reason: "wrong_room" };

  const raw = input.ticket?.trim() ?? "";
  const parts = raw.split(".");
  if (parts.length !== 2) return { ok: false, reason: "bad_format" };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { ok: false, reason: "bad_format" };

  const expectedSig = signPayload(payloadB64, secret);
  if (!macEqual(sigB64, expectedSig)) {
    return { ok: false, reason: "bad_mac" };
  }

  const payloadBuf = b64urlDecode(payloadB64);
  if (!payloadBuf) return { ok: false, reason: "bad_payload" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadBuf.toString("utf8"));
  } catch {
    return { ok: false, reason: "bad_payload" };
  }

  const claims = parseClaims(parsed);
  if (!claims) {
    // Distinguish version vs general payload when possible.
    if (
      parsed &&
      typeof parsed === "object" &&
      (parsed as { v?: unknown }).v !== JOIN_TICKET_VERSION
    ) {
      return { ok: false, reason: "bad_version" };
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      ((parsed as { kind?: unknown }).kind === "member" ||
        (parsed as { kind?: unknown }).kind === "guest")
    ) {
      return { ok: false, reason: "bad_subject" };
    }
    return { ok: false, reason: "bad_payload" };
  }

  if (claims.kind === "member" && !claims.userId) {
    return { ok: false, reason: "bad_subject" };
  }
  if (claims.kind === "guest" && !claims.guestId) {
    return { ok: false, reason: "bad_kind" };
  }

  const nowSec = Math.floor(input.nowSec ?? Date.now() / 1000);
  const skew = input.skewSec ?? JOIN_TICKET_CLOCK_SKEW_SEC;
  if (claims.exp + skew < nowSec) {
    return { ok: false, reason: "expired" };
  }

  if (claims.roomId !== expectedRoomId) {
    return { ok: false, reason: "wrong_room" };
  }

  if (input.expectedSessionId !== undefined) {
    const want = input.expectedSessionId.trim();
    if (!want || claims.sessionId !== want) {
      return { ok: false, reason: "wrong_session" };
    }
  }

  return { ok: true, claims };
}

/**
 * Honest reminder for docs / later API gates:
 * verifying HMAC proves forge resistance, not that the session is still live
 * in the ledger or that the ticket was never replayed after leave.
 */
export const JOIN_TICKET_REPLAY_LIMITATION =
  "HMAC-SHA256 join tickets bind room/session/subject/exp but are not full replay defense. Presence occupancy and post-leave revoke require Postgres presence_sessions (SQL 011) with atomic enter/heartbeat/leave — never Vercel per-isolate memory as security SoT.";
