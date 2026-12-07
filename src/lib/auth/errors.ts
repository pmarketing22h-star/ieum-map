/**
 * Map Supabase Auth / network errors to cozy Korean copy.
 * Never expose raw stack traces or keys.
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
    blob.includes("over_email_send_rate_limit") ||
    blob.includes("email rate limit") ||
    blob.includes("rate limit")
  ) {
    return "지금은 메일 발송이 많아요. 잠시 후 다시 시도해 주세요. (Preview는 시간당 발송 한도가 작을 수 있어요)";
  }
  if (
    blob.includes("email_address_not_authorized") ||
    blob.includes("not authorized")
  ) {
    return "이 이메일로는 아직 확인할 수 없어요. Preview 기본 메일은 팀 멤버 주소만 허용됩니다. 커스텀 SMTP 설정 후 다시 시도해 주세요.";
  }
  if (
    blob.includes("user already registered") ||
    blob.includes("already been registered") ||
    blob.includes("already registered")
  ) {
    return "이미 가입된 이메일이에요. 로그인해 주세요.";
  }
  if (
    blob.includes("invalid login credentials") ||
    blob.includes("invalid credentials")
  ) {
    return "이메일 또는 비밀번호가 맞지 않아요.";
  }
  if (blob.includes("email not confirmed") || blob.includes("not confirmed")) {
    return "이메일 인증이 아직이에요. 받은편지함의 확인 링크를 눌러 주세요.";
  }
  if (blob.includes("password") && blob.includes("least")) {
    return "비밀번호는 6자 이상으로 입력해 주세요.";
  }
  if (blob.includes("invalid email") || blob.includes("unable to validate email")) {
    return "이메일 형식을 확인해 주세요.";
  }
  if (blob.includes("signup is disabled") || blob.includes("signups not allowed")) {
    return "지금은 회원가입이 열려 있지 않아요. Supabase Auth 설정을 확인해 주세요.";
  }
  if (blob.includes("same password")) {
    return "새 비밀번호는 이전과 달라야 해요.";
  }
  if (blob.includes("expired") || blob.includes("otp_expired")) {
    return "링크가 만료됐어요. 비밀번호 재설정을 다시 요청해 주세요.";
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

  // Fallback — keep short, no secrets.
  if (raw && raw.length < 120 && !raw.includes("apikey")) {
    return `요청을 처리하지 못했어요. (${raw})`;
  }
  return "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
