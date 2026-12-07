/**
 * Durable last Google Auth attempt summary for /auth/debug (path D).
 * Flags only — no tokens, codes, cookies, emails, secrets.
 */

export const AUTH_LAST_ATTEMPT_KEY = "ieum-auth-last-attempt-v1";

export type AuthLastAttempt = {
  t: number;
  ok: boolean;
  errorPresent: boolean;
  nextPath: string | null;
  hasSession: boolean;
  hasUser: boolean;
  profilePresent: boolean;
  onboardingCompleted: boolean | null;
  navigated: boolean;
  pathAtCapture: string;
  hasAuthCodeParam: boolean;
  hasOAuthErrorParam: boolean;
};

export function writeAuthLastAttempt(attempt: AuthLastAttempt): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      AUTH_LAST_ATTEMPT_KEY,
      JSON.stringify(attempt),
    );
  } catch {
    /* ignore */
  }
}

export function readAuthLastAttempt(): AuthLastAttempt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(AUTH_LAST_ATTEMPT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthLastAttempt;
  } catch {
    return null;
  }
}
