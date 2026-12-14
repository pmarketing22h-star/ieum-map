/**
 * Phase 5.3 — interest tags + complete_member_onboarding RPC client.
 * Catalog mirrors supabase/drafts/007_interests_phase53.sql (slug ↔ label_ko).
 * Never marks success from localStorage alone.
 */

import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";

export const MIN_INTERESTS = 3;

export interface InterestTag {
  slug: string;
  labelKo: string;
  sortOrder: number;
}

/** Canonical 24 tags — must match SQL seed. */
export const INTEREST_CATALOG: readonly InterestTag[] = [
  { slug: "cafe", labelKo: "카페", sortOrder: 10 },
  { slug: "dessert", labelKo: "디저트", sortOrder: 20 },
  { slug: "food", labelKo: "맛집", sortOrder: 30 },
  { slug: "exhibition", labelKo: "전시", sortOrder: 40 },
  { slug: "music", labelKo: "음악", sortOrder: 50 },
  { slug: "performance", labelKo: "공연", sortOrder: 60 },
  { slug: "festival", labelKo: "페스티벌", sortOrder: 70 },
  { slug: "popup_store", labelKo: "팝업스토어", sortOrder: 80 },
  { slug: "fashion", labelKo: "패션", sortOrder: 90 },
  { slug: "photo", labelKo: "사진", sortOrder: 100 },
  { slug: "running", labelKo: "러닝", sortOrder: 110 },
  { slug: "bike", labelKo: "자전거", sortOrder: 120 },
  { slug: "hiking", labelKo: "등산", sortOrder: 130 },
  { slug: "fitness", labelKo: "운동", sortOrder: 140 },
  { slug: "travel", labelKo: "여행", sortOrder: 150 },
  { slug: "walk", labelKo: "산책", sortOrder: 160 },
  { slug: "movie", labelKo: "영화", sortOrder: 170 },
  { slug: "reading", labelKo: "독서", sortOrder: 180 },
  { slug: "game", labelKo: "게임", sortOrder: 190 },
  { slug: "pet", labelKo: "반려동물", sortOrder: 200 },
  { slug: "craft", labelKo: "공예", sortOrder: 210 },
  { slug: "nature", labelKo: "자연", sortOrder: 220 },
  { slug: "tech", labelKo: "IT·테크", sortOrder: 230 },
  { slug: "social", labelKo: "소셜 모임", sortOrder: 240 },
] as const;

const CATALOG_SLUGS = new Set(INTEREST_CATALOG.map((t) => t.slug));

export function normalizeInterestSlugs(slugs: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of slugs) {
    const s = raw.trim();
    if (!s || seen.has(s)) continue;
    if (!CATALOG_SLUGS.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

export function validateInterestSelection(slugs: string[]): {
  ok: boolean;
  slugs: string[];
  reason?: "too_few" | "invalid";
} {
  const raw = slugs.map((s) => s.trim()).filter(Boolean);
  const hasUnknown = raw.some((s) => !CATALOG_SLUGS.has(s));
  const cleaned = normalizeInterestSlugs(slugs);
  if (hasUnknown) {
    return { ok: false, slugs: cleaned, reason: "invalid" };
  }
  if (cleaned.length < MIN_INTERESTS) {
    return { ok: false, slugs: cleaned, reason: "too_few" };
  }
  return { ok: true, slugs: cleaned };
}

export async function fetchInterestTagsFromDb(): Promise<InterestTag[] | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("interest_tags")
      .select("slug, label_ko, sort_order")
      .eq("active", true)
      .order("sort_order", { ascending: true });
    if (error || !data?.length) return null;
    return data.map((row) => ({
      slug: row.slug as string,
      labelKo: row.label_ko as string,
      sortOrder: Number(row.sort_order) || 0,
    }));
  } catch {
    return null;
  }
}

/** Prefer DB tags when 007 is applied; else client catalog (save still needs RPC). */
export async function loadInterestCatalog(): Promise<InterestTag[]> {
  const remote = await fetchInterestTagsFromDb();
  if (remote && remote.length >= MIN_INTERESTS) return remote;
  return [...INTEREST_CATALOG];
}

export async function fetchOwnInterestSlugs(
  userId: string,
): Promise<string[] | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("profile_interests")
      .select("tag_slug")
      .eq("user_id", userId);
    if (error) return null;
    if (!data) return [];
    return data.map((r) => r.tag_slug as string);
  } catch {
    return null;
  }
}

function mapCompleteError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("min_three_interests")) {
    return "관심사를 3개 이상 선택해 주세요.";
  }
  if (m.includes("invalid_interest_tags")) {
    return "선택할 수 없는 관심사가 있어요. 다시 골라 주세요.";
  }
  if (m.includes("profile_incomplete")) {
    return "닉네임·아바타를 먼저 저장해 주세요.";
  }
  if (m.includes("not_authenticated") || m.includes("42501")) {
    return "로그인이 필요해요.";
  }
  if (
    m.includes("could not find") ||
    m.includes("schema cache") ||
    m.includes("complete_member_onboarding") ||
    m.includes("pgrst202")
  ) {
    return "관심사 저장 API가 아직 없어요. Preview에 SQL 007이 적용됐는지 확인해 주세요.";
  }
  return `관심사 저장 실패: ${message.slice(0, 160)}`;
}

/**
 * Atomic: replace interests + set onboarding_completed_at via SECURITY DEFINER RPC.
 * On failure: ok=false — callers must NOT soft-complete or navigate as success.
 */
export async function completeMemberOnboarding(slugs: string[]): Promise<{
  ok: boolean;
  reason?: string;
  tagSlugs?: string[];
  completedAt?: string | null;
}> {
  const v = validateInterestSelection(slugs);
  if (!v.ok) {
    return {
      ok: false,
      reason:
        v.reason === "invalid"
          ? "선택할 수 없는 관심사가 있어요."
          : "관심사를 3개 이상 선택해 주세요.",
      tagSlugs: v.slugs,
    };
  }

  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb.rpc("complete_member_onboarding", {
      p_tag_slugs: v.slugs,
    });

    if (error) {
      return { ok: false, reason: mapCompleteError(error.message || "unknown") };
    }

    const payload = data as {
      ok?: boolean;
      tag_slugs?: string[];
      onboarding_completed_at?: string;
    } | null;

    if (!payload?.ok || !payload.onboarding_completed_at) {
      return {
        ok: false,
        reason: "온보딩 완료 확인에 실패했어요. DB에 반영되지 않았어요.",
      };
    }

    return {
      ok: true,
      tagSlugs: payload.tag_slugs ?? v.slugs,
      completedAt: payload.onboarding_completed_at,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, reason: mapCompleteError(msg) };
  }
}
