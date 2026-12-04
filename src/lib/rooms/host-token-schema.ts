/**
 * Preview DBs that predate migration 005 reject inserts that set
 * `host_token_hash`. Detect that so create can degrade instead of 500.
 * No Supabase client imports — safe for smoke tests.
 */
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
