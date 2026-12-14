/**
 * Optional member bio (Phase 5.4). DB CHECK: null or char_length ≤ 160.
 */

export const BIO_MAX = 160;

export function normalizeBioInput(raw: string | null | undefined): string {
  if (raw == null) return "";
  return raw.replace(/\r\n/g, "\n").trim();
}

export function validateBio(raw: string | null | undefined): {
  ok: boolean;
  value: string | null;
  message?: string;
} {
  const value = normalizeBioInput(raw);
  if (!value) return { ok: true, value: null };
  if (value.length > BIO_MAX) {
    return {
      ok: false,
      value,
      message: `소개는 ${BIO_MAX}자까지예요.`,
    };
  }
  return { ok: true, value };
}
