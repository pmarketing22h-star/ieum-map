/**
 * Phase 5.5.4 B3-0 — server-only IEUM_JOIN_SECRET accessor.
 *
 * Rules:
 * - Never import this module from client components / `"use client"` trees.
 * - Never put the value in NEXT_PUBLIC_*, API JSON, logs, GitHub, or reports.
 * - Missing / too-short secret → fail-closed (null). Callers must reject mint/verify.
 * - Do not derive from SUPABASE_SERVICE_ROLE_KEY (rotation / privilege coupling).
 *
 * User registration (Preview Vercel): generate locally, paste into Dashboard env —
 * see .env.example. Agents must not invent or echo secret values in chat.
 */

import {
  IEUM_JOIN_SECRET_ENV,
  JOIN_SECRET_MIN_BYTES,
} from "./constants";

declare global {
  // Test-only override; production code never sets this.
  // eslint-disable-next-line no-var
  var __ieumJoinSecretForTests: string | undefined;
}

/**
 * Cryptographically secure random secret for operators (document only).
 * Example generation (run locally; do not paste the output into chat/PRs):
 *
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
 *
 * Or: `openssl rand -base64 32`
 */
export function describeJoinSecretGeneration(): string {
  return [
    "Generate a ≥32-byte cryptographically secure random value locally,",
    "e.g. `node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\"`",
    "or `openssl rand -base64 32`.",
    `Register it as server-only env \`${IEUM_JOIN_SECRET_ENV}\` on Preview Vercel`,
    "(Production Settings → Environment Variables).",
    "Never use NEXT_PUBLIC_*. Never commit the value. Never log it.",
    "Rotate = all outstanding tickets die (clients must re-enter) — acceptable.",
  ].join(" ");
}

/**
 * Read the join HMAC secret. Returns null when unset/invalid → fail-closed.
 * Does not throw; does not log the value.
 */
export function getJoinSecret(): string | null {
  const fromTest =
    typeof globalThis.__ieumJoinSecretForTests === "string"
      ? globalThis.__ieumJoinSecretForTests
      : undefined;
  const raw = (fromTest ?? process.env[IEUM_JOIN_SECRET_ENV] ?? "").trim();
  if (!raw) return null;
  // Reject obviously short placeholders; UTF-8 byte length ≥ 32.
  if (Buffer.byteLength(raw, "utf8") < JOIN_SECRET_MIN_BYTES) return null;
  return raw;
}

/** True when mint/verify may proceed. */
export function isJoinSecretConfigured(): boolean {
  return getJoinSecret() !== null;
}

/** Test helper — never call from app routes. */
export function setJoinSecretForTests(secret: string | null): void {
  if (secret === null) {
    delete globalThis.__ieumJoinSecretForTests;
    return;
  }
  globalThis.__ieumJoinSecretForTests = secret;
}
