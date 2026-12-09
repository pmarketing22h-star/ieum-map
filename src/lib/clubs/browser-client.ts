/**
 * Phase 8.3 — browser helpers for Club list/create APIs (JWT Bearer when member).
 */

import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import { hasSupabaseEnv } from "@/lib/supabase/client";
import type { ClubJoinMode, ClubRegionSido } from "./regions";
import type { ClubPublicCard, CreateClubInput } from "./types";

export type ClubListTab = "all" | "taste" | "nearby" | "mine";

export interface ClubListParams {
  page?: number;
  limit?: number;
  region_sido?: string | null;
  join_mode?: ClubJoinMode | null;
  tag?: string | null;
  q?: string | null;
  mine?: boolean;
  /** Attach member JWT when available (needed for mine=1). */
  asMember?: boolean;
}

export type ClubFetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; status: number };

async function readAccessToken(wantMember: boolean): Promise<string | null> {
  if (!wantMember || !hasSupabaseEnv()) return null;
  try {
    const { data } = await getSupabaseAuthClient().auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

async function parseError(res: Response): Promise<{ error: string; code?: string }> {
  try {
    const body = (await res.json()) as { error?: string; code?: string };
    return {
      error: body.error?.trim() || "요청을 처리하지 못했어요.",
      code: body.code,
    };
  } catch {
    return { error: "요청을 처리하지 못했어요." };
  }
}

/** GET /api/clubs — guests OK; mine requires member JWT. */
export async function fetchClubsList(
  params: ClubListParams = {},
): Promise<
  ClubFetchResult<{ clubs: ClubPublicCard[]; page: number; limit: number }>
> {
  const q = new URLSearchParams();
  if (params.page && params.page > 1) q.set("page", String(params.page));
  if (params.limit) q.set("limit", String(params.limit));
  if (params.region_sido) q.set("region_sido", params.region_sido);
  if (params.join_mode) q.set("join_mode", params.join_mode);
  if (params.tag) q.set("tag", params.tag);
  if (params.q) q.set("q", params.q);
  if (params.mine) q.set("mine", "1");

  const asMember = Boolean(params.asMember || params.mine);
  const accessToken = await readAccessToken(asMember);
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    const qs = q.toString();
    res = await fetch(qs ? `/api/clubs?${qs}` : "/api/clubs", {
      method: "GET",
      headers,
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 클럽 목록을 불러오지 못했어요.",
      status: 0,
    };
  }

  if (!res.ok) {
    const err = await parseError(res);
    return { ok: false, error: err.error, code: err.code, status: res.status };
  }

  const body = (await res.json()) as {
    clubs?: ClubPublicCard[];
    page?: number;
    limit?: number;
  };
  return {
    ok: true,
    data: {
      clubs: Array.isArray(body.clubs) ? body.clubs : [],
      page: Number(body.page) || 1,
      limit: Number(body.limit) || 20,
    },
  };
}

/** POST /api/clubs — member JWT required. */
export async function createClub(
  input: CreateClubInput,
): Promise<ClubFetchResult<{ club: ClubPublicCard }>> {
  const accessToken = await readAccessToken(true);
  if (!accessToken) {
    return {
      ok: false,
      error: "로그인이 필요해요.",
      code: "club_not_authenticated",
      status: 401,
    };
  }

  let res: Response;
  try {
    res = await fetch("/api/clubs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        name: input.name,
        intro: input.intro,
        region_sido: input.region_sido,
        region_sigungu: input.region_sigungu,
        join_mode: input.join_mode,
        capacity: input.capacity,
        tag_slugs: input.tag_slugs,
        cover_interest_slug: input.cover_interest_slug,
      }),
    });
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 클럽을 만들지 못했어요.",
      status: 0,
    };
  }

  if (!res.ok) {
    const err = await parseError(res);
    return { ok: false, error: err.error, code: err.code, status: res.status };
  }

  const body = (await res.json()) as { club?: ClubPublicCard };
  if (!body.club?.id) {
    return {
      ok: false,
      error: "클럽이 만들어졌는지 확인할 수 없어요.",
      status: res.status,
    };
  }
  return { ok: true, data: { club: body.club } };
}

export type ClubCreateDraft = {
  name: string;
  intro: string;
  region_sido: ClubRegionSido;
  region_sigungu: string;
  join_mode: ClubJoinMode;
  capacity: 10 | 20 | 30 | 50;
  tag_slugs: string[];
};
