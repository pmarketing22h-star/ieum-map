/**
 * Phase 5.5.4 B2 — in-process chat anti-spam.
 *
 * Serverless note: buckets are per Node isolate (Vercel instance), NOT shared
 * across the fleet. Client-only throttling is insufficient; this is still
 * required as a first server gate. B3 tickets / optional shared store later.
 */

export const CHAT_RATE = {
  /** Max body length (matches DB CHECK + UI). */
  maxLength: 160,
  /** Token-bucket capacity (burst). */
  burst: 5,
  /** Ms to refill one token after a send (~0.5 msg/s sustained). */
  refillMs: 2000,
  /** Same body within this window → 429 (dup / accidental double-send). */
  dupWindowMs: 5000,
  /** Same body this many times inside repeatWindowMs → 429. */
  repeatCount: 3,
  /** Window for repeat-body spam. */
  repeatWindowMs: 30_000,
} as const;

interface Bucket {
  tokens: number;
  lastRefill: number;
  lastBody: string | null;
  lastBodyAt: number;
  recentBodies: { body: string; at: number }[];
}

declare global {
  var __ieumChatRateBuckets: Map<string, Bucket> | undefined;
}

function store(): Map<string, Bucket> {
  if (!globalThis.__ieumChatRateBuckets) {
    globalThis.__ieumChatRateBuckets = new Map();
  }
  return globalThis.__ieumChatRateBuckets;
}

function bucketKey(roomId: string, sessionId: string): string {
  return `${roomId}::${sessionId}`;
}

function getBucket(roomId: string, sessionId: string): Bucket {
  const key = bucketKey(roomId, sessionId);
  const buckets = store();
  let b = buckets.get(key);
  if (!b) {
    b = {
      tokens: CHAT_RATE.burst,
      lastRefill: Date.now(),
      lastBody: null,
      lastBodyAt: 0,
      recentBodies: [],
    };
    buckets.set(key, b);
  }
  return b;
}

function refill(b: Bucket, now: number): void {
  if (b.tokens >= CHAT_RATE.burst) {
    b.lastRefill = now;
    return;
  }
  const elapsed = now - b.lastRefill;
  if (elapsed < CHAT_RATE.refillMs) return;
  const add = Math.floor(elapsed / CHAT_RATE.refillMs);
  if (add <= 0) return;
  b.tokens = Math.min(CHAT_RATE.burst, b.tokens + add);
  b.lastRefill += add * CHAT_RATE.refillMs;
}

export type ChatRateDecision =
  | { ok: true }
  | {
      ok: false;
      reason: "blank" | "too_long" | "burst" | "dup" | "repeat";
      retryAfterMs?: number;
    };

/**
 * Validate body + consume one token when allowed.
 * Call only after room existence checks.
 */
export function checkAndConsumeChatRate(input: {
  roomId: string;
  sessionId: string;
  body: string;
}): ChatRateDecision {
  const trimmed = input.body.replace(/\s+/g, " ").trim();
  if (!trimmed) return { ok: false, reason: "blank" };
  if (trimmed.length > CHAT_RATE.maxLength) {
    return { ok: false, reason: "too_long" };
  }

  const now = Date.now();
  const b = getBucket(input.roomId, input.sessionId);
  refill(b, now);

  if (
    b.lastBody === trimmed &&
    now - b.lastBodyAt < CHAT_RATE.dupWindowMs
  ) {
    return {
      ok: false,
      reason: "dup",
      retryAfterMs: CHAT_RATE.dupWindowMs - (now - b.lastBodyAt),
    };
  }

  b.recentBodies = b.recentBodies.filter(
    (row) => now - row.at < CHAT_RATE.repeatWindowMs,
  );
  const same = b.recentBodies.filter((row) => row.body === trimmed).length;
  if (same >= CHAT_RATE.repeatCount - 1) {
    return {
      ok: false,
      reason: "repeat",
      retryAfterMs: CHAT_RATE.repeatWindowMs,
    };
  }

  if (b.tokens < 1) {
    const wait = CHAT_RATE.refillMs - (now - b.lastRefill);
    return {
      ok: false,
      reason: "burst",
      retryAfterMs: Math.max(250, wait),
    };
  }

  b.tokens -= 1;
  b.lastBody = trimmed;
  b.lastBodyAt = now;
  b.recentBodies.push({ body: trimmed, at: now });
  return { ok: true };
}

/** Test helper — clear isolate buckets between smoke runs. */
export function resetChatRateLimitForTests(): void {
  store().clear();
}

export function chatRateLimitMessage(
  reason: Exclude<ChatRateDecision, { ok: true }>["reason"],
): string {
  switch (reason) {
    case "blank":
      return "메시지를 입력해 주세요.";
    case "too_long":
      return `메시지는 ${CHAT_RATE.maxLength}자까지 보낼 수 있어요.`;
    case "dup":
      return "같은 메시지를 너무 빠르게 보냈어요. 잠시 후 다시 시도해 주세요.";
    case "repeat":
      return "같은 말을 너무 자주 보내고 있어요. 조금 쉬었다가 보내 주세요.";
    case "burst":
      return "채팅이 너무 빨라요. 잠시만 기다려 주세요.";
    default:
      return "잠시 후 다시 보내 주세요.";
  }
}
