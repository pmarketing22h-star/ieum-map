/**
 * Safe Auth diagnostics — never log tokens, codes, emails, or secrets.
 */

import { isAuthDebugEnabled, pushAuthDebugStep } from "./auth-debug";

type AuthLogPhase =
  | "oauth_start"
  | "oauth_callback"
  | "session"
  | "navigate"
  | "ui";

export function authLog(
  phase: AuthLogPhase,
  message: string,
  meta?: Record<string, string | number | boolean | null | undefined>,
): void {
  if (typeof window === "undefined") return;
  const safe: Record<string, string | number | boolean | null | undefined> = {};
  if (meta) {
    for (const [key, value] of Object.entries(meta)) {
      const k = key.toLowerCase();
      const blocked =
        k === "code" ||
        k === "authcode" ||
        k.endsWith("token") ||
        k.includes("accesstoken") ||
        k.includes("refreshtoken") ||
        k.includes("email") ||
        k.includes("secret") ||
        k.includes("password") ||
        k.includes("authorization") ||
        k.includes("cookie") ||
        k.includes("verifier");
      if (blocked) continue;
      safe[key] = value;
    }
  }
  if (isAuthDebugEnabled()) {
    pushAuthDebugStep(phase, message, safe);
    // eslint-disable-next-line no-console
    console.info(`[ieum-auth:${phase}] ${message}`, safe);
  }
}
