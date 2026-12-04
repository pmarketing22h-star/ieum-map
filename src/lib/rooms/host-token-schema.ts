/**
 * Preview DBs that predate migration 005 reject inserts that set
 * `host_token_hash`. Detect that so create can degrade instead of 500.
 * No Supabase client imports — safe for smoke tests.
 */

/** User-facing (Preview-only) when create succeeds without a host token. */
export const HOST_DELETE_SCHEMA_HINT =
  "방 삭제가 비활성입니다. Preview Supabase에 supabase/migrations/005_room_host_token.sql을 적용한 뒤 새 방을 만들어 주세요. (Production 미적용)";

export function isMissingHostTokenHashColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    hint?: unknown;
  };
  const code = typeof record.code === "string" ? record.code : "";
  const text = [record.message, record.details, record.hint]
    .filter((part): part is string => typeof part === "string")
    .join(" ")
    .toLowerCase();
  if (!text.includes("host_token_hash")) return false;
  return (
    code === "PGRST204" ||
    code === "42703" ||
    text.includes("schema cache") ||
    text.includes("does not exist") ||
    text.includes("could not find")
  );
}
