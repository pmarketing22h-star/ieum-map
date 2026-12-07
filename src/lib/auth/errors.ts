/**
 * Map Supabase Auth / OAuth / network errors to cozy Korean copy.
 * Never expose raw stack traces, keys, or Google Client Secret.
 */

export function mapAuthErrorMessage(error: unknown): string {
  const raw =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : error instanceof Error
        ? error.message
        : String(error ?? "");
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status: unknown }).status)
      : NaN;

  const blob = `${code} ${raw}`.toLowerCase();

  if (
    blob.includes("provider is not enabled") ||
    blob.includes("unsupported provider") ||
    blob.includes("validation_failed")
  ) {
    return "Google 로그인이 아직 켜져 있지 않아요. Supabase Dashboard에서 Google provider를 확인해 주세요.";
  }
  if (
    blob.includes("redirect_uri_mismatch") ||
    blob.includes("redirect uri") ||
    blob.includes("invalid redirect")
  ) {
    return "리다이렉트 URL이 맞지 않아요. Google Cloud / Supabase Redirect URLs를 확인해 주세요.";
  }
  if (
    blob.includes("access_denied") ||
    blob.includes("user cancelled") ||
    blob.includes("user denied")
  ) {
    return "Google 로그인을 취소했어요. 다시 시도할 수 있어요.";
  }
  if (blob.includes("oauth") && blob.includes("error")) {
    return "Google 로그인 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.";
  }
  if (
    blob.includes("pkce") ||
    blob.includes("code verifier") ||
    blob.includes("code_verifier")
  ) {
    return "로그인 확인 코드가 맞지 않아요. Google로 다시 로그인해 주세요.";
  }
  if (blob.includes("expired") || blob.includes("otp_expired")) {
    return "로그인 세션이 만료됐어요. Google로 다시 로그인해 주세요.";
  }
  if (
    blob.includes("failed to fetch") ||
    blob.includes("network") ||
    status === 0
  ) {
    return "네트워크 연결을 확인해 주세요.";
  }
  if (blob.includes("supabase env missing") || blob.includes("env missing")) {
    return "Auth용 Supabase 환경 변수가 아직 없어요. Preview에 URL/anon 키가 있는지 확인해 주세요.";
  }
  if (blob.includes("rate limit")) {
    return "요청이 많아요. 잠시 후 다시 시도해 주세요.";
  }

  if (raw && raw.length < 120 && !raw.includes("apikey") && !raw.includes("secret")) {
    return `요청을 처리하지 못했어요. (${raw})`;
  }
  return "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
