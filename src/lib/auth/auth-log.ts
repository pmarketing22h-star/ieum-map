/**
 * Safe Auth diagnostics — never log tokens, codes, emails, or secrets.
 */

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
  // Opt-in or always-on lightweight console for Preview debugging.
  const safe: Record<string, string | number | boolean | null | undefined> = {};
  if (meta) {
    for (const [key, value] of Object.entries(meta)) {
      const k = key.toLowerCase();
      if (
        k.includes("token") ||
        k.includes("code") ||
        k.includes("email") ||
        k.includes("secret") ||
        k.includes("password") ||
        k.includes("authorization")
      ) {
        continue;
      }
      safe[key] = value;
    }
  }
  // eslint-disable-next-line no-console
  console.info(`[ieum-auth:${phase}] ${message}`, safe);
}
