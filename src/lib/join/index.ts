/**
 * Phase 5.5.4 B3-0 — join ticket crypto (server-only).
 * Do not import from client bundles.
 */

export {
  IEUM_JOIN_SECRET_ENV,
  JOIN_SECRET_MIN_BYTES,
  JOIN_TICKET_CLOCK_SKEW_SEC,
  JOIN_TICKET_TTL_SEC,
  JOIN_TICKET_VERSION,
  PRESENCE_HEARTBEAT_INTERVAL_SEC,
  PRESENCE_SESSION_SOFT_TTL_SEC,
} from "./constants";

export {
  describeJoinSecretGeneration,
  getJoinSecret,
  isJoinSecretConfigured,
  setJoinSecretForTests,
} from "./secret";

export {
  JOIN_TICKET_REPLAY_LIMITATION,
  mintJoinTicket,
  verifyJoinTicket,
  type JoinTicketClaims,
  type JoinTicketKind,
  type JoinTicketVerifyReason,
  type JoinTicketVerifyResult,
  type MintJoinTicketInput,
  type VerifyJoinTicketInput,
} from "./ticket";
