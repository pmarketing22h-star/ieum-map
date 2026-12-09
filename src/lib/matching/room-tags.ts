/**
 * Phase 6.1 — room interest tag validation (max 3, same 24 catalog).
 */

import { normalizeInterestSlugs } from "@/lib/auth/interests";
import { MAX_ROOM_INTEREST_TAGS } from "./types";

export function normalizeRoomInterestSlugs(
  slugs: readonly string[] | null | undefined,
): string[] {
  return normalizeInterestSlugs([...(slugs ?? [])]).slice(
    0,
    MAX_ROOM_INTEREST_TAGS,
  );
}

export function validateRoomInterestSelection(
  slugs: readonly string[] | null | undefined,
): { ok: boolean; slugs: string[]; reason?: "too_many" | "invalid" } {
  const raw = (slugs ?? []).map((s) => String(s).trim()).filter(Boolean);
  const uniqueRaw = Array.from(new Set(raw));
  const cleaned = normalizeInterestSlugs(uniqueRaw);
  if (cleaned.length !== uniqueRaw.length) {
    return { ok: false, slugs: cleaned, reason: "invalid" };
  }
  if (cleaned.length > MAX_ROOM_INTEREST_TAGS) {
    return {
      ok: false,
      slugs: cleaned.slice(0, MAX_ROOM_INTEREST_TAGS),
      reason: "too_many",
    };
  }
  return { ok: true, slugs: cleaned };
}
