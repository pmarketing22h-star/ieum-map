import { createHash, randomBytes, timingSafeEqual } from "crypto";

/** Long random token for room host proof (never persisted in DB). */
export function generateHostToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashHostToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyHostToken(
  plaintext: string,
  expectedHash: string | null | undefined,
): boolean {
  if (!plaintext || !expectedHash) return false;
  const actual = hashHostToken(plaintext);
  if (actual.length !== expectedHash.length) return false;
  try {
    return timingSafeEqual(
      Buffer.from(actual, "utf8"),
      Buffer.from(expectedHash, "utf8"),
    );
  } catch {
    return false;
  }
}
