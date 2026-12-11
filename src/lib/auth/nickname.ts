/**
 * Member nickname validation (KR/EN). Guest nicknames stay in localStorage —
 * uniqueness is enforced only among `profiles` rows, not guests.
 */

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;

/** Hangul syllables/jamo + Latin + digits + underscore. No spaces/@. */
const NICKNAME_RE = /^[\p{Script=Hangul}A-Za-z0-9_]+$/u;

export type NicknameIssue =
  | "empty"
  | "too_short"
  | "too_long"
  | "invalid_chars"
  | "looks_like_email";

export function normalizeNicknameInput(raw: string): string {
  return raw.trim().replace(/\s+/g, "");
}

export function validateNickname(raw: string): {
  ok: boolean;
  value: string;
  issue?: NicknameIssue;
  message?: string;
} {
  const value = normalizeNicknameInput(raw);
  if (!value) {
    return {
      ok: false,
      value,
      issue: "empty",
      message: "닉네임을 입력해 주세요.",
    };
  }
  if (value.includes("@") || /\.[a-z]{2,}$/i.test(value)) {
    return {
      ok: false,
      value,
      issue: "looks_like_email",
      message: "이메일·실명은 닉네임으로 쓸 수 없어요.",
    };
  }
  if (value.length < NICKNAME_MIN) {
    return {
      ok: false,
      value,
      issue: "too_short",
      message: `닉네임은 ${NICKNAME_MIN}자 이상이어야 해요.`,
    };
  }
  if (value.length > NICKNAME_MAX) {
    return {
      ok: false,
      value,
      issue: "too_long",
      message: `닉네임은 ${NICKNAME_MAX}자까지예요.`,
    };
  }
  if (!NICKNAME_RE.test(value)) {
    return {
      ok: false,
      value,
      issue: "invalid_chars",
      message: "한글·영문·숫자·밑줄(_)만 쓸 수 있어요.",
    };
  }
  return { ok: true, value };
}
