/**
 * Phase 5.5.4 B2.2 A — accurate sender_user_id column detection (no env vars).
 * Generic DB errors must NOT be treated as missing-column.
 */

export type SenderUserIdColumnState = "unknown" | "present" | "absent";

declare global {
  var __ieumSenderUserIdColumn: SenderUserIdColumnState | undefined;
}

export function getSenderUserIdColumnState(): SenderUserIdColumnState {
  return globalThis.__ieumSenderUserIdColumn ?? "unknown";
}

export function setSenderUserIdColumnState(
  state: SenderUserIdColumnState,
): void {
  globalThis.__ieumSenderUserIdColumn = state;
}

/** Test helper. */
export function resetSenderUserIdColumnStateForTests(): void {
  globalThis.__ieumSenderUserIdColumn = undefined;
}

/**
 * True only when error clearly names sender_user_id as missing.
 * Does not treat unrelated 500 / RLS / network failures as absent.
 */
export function isMissingSenderUserIdColumnError(error: unknown): boolean {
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
  if (!text.includes("sender_user_id")) return false;
  return (
    code === "PGRST204" ||
    code === "42703" ||
    text.includes("schema cache") ||
    text.includes("does not exist") ||
    text.includes("could not find")
  );
}
