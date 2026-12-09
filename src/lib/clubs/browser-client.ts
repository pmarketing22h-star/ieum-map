/**
 * Phase 8.3/8.4 — browser helpers for Club list/create/detail/manage APIs.
 */

import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";
import { hasSupabaseEnv } from "@/lib/supabase/client";
import type { ClubJoinMode, ClubRegionSido } from "./regions";
import type {
  ClubChatMessage,
  ClubDetail,
  ClubJoinRequestState,
  ClubMemberView,
  ClubMembershipState,
  ClubMineCard,
  ClubPendingJoinItem,
  ClubPublicCard,
  CreateClubInput,
} from "./types";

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

export type ClubDetailPayload = {
  club: ClubDetail;
  membership: ClubMembershipState | null;
  join_request: ClubJoinRequestState | null;
  pending_requests: ClubJoinRequestState[];
  members: ClubMemberView[];
};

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

async function memberPost(
  path: string,
  body?: unknown,
): Promise<ClubFetchResult<Record<string, unknown>>> {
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
    res = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 요청을 보내지 못했어요.",
      status: 0,
    };
  }

  if (!res.ok) {
    const err = await parseError(res);
    return { ok: false, error: err.error, code: err.code, status: res.status };
  }

  try {
    const data = (await res.json()) as Record<string, unknown>;
    return { ok: true, data };
  } catch {
    return { ok: true, data: {} };
  }
}

export type ClubListPayload = {
  clubs: ClubPublicCard[] | ClubMineCard[];
  pending_requests: ClubPendingJoinItem[];
  page: number;
  limit: number;
};

function isMembershipState(value: unknown): value is ClubMembershipState {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.role === "string" && typeof row.joined_at === "string";
}

/** GET /api/clubs — guests OK; mine requires member JWT. */
export async function fetchClubsList(
  params: ClubListParams = {},
): Promise<ClubFetchResult<ClubListPayload>> {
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
    clubs?: Array<ClubPublicCard & { membership?: ClubMembershipState }>;
    pending_requests?: ClubPendingJoinItem[];
    page?: number;
    limit?: number;
  };
  const clubs = Array.isArray(body.clubs)
    ? body.clubs.map((club) => {
        if (params.mine && isMembershipState(club.membership)) {
          return { ...club, membership: club.membership } as ClubMineCard;
        }
        return club as ClubPublicCard;
      })
    : [];
  return {
    ok: true,
    data: {
      clubs,
      pending_requests: Array.isArray(body.pending_requests)
        ? body.pending_requests
        : [],
      page: Number(body.page) || 1,
      limit: Number(body.limit) || 20,
    },
  };
}

/** GET /api/clubs/[id] — guests get public card; members get roster when joined. */
export async function fetchClubDetail(
  clubId: string,
  opts?: { asMember?: boolean },
): Promise<ClubFetchResult<ClubDetailPayload>> {
  const asMember = opts?.asMember !== false;
  const accessToken = await readAccessToken(asMember);
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}`, {
      method: "GET",
      headers,
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 클럽을 불러오지 못했어요.",
      status: 0,
    };
  }

  if (!res.ok) {
    const err = await parseError(res);
    return { ok: false, error: err.error, code: err.code, status: res.status };
  }

  const body = (await res.json()) as Partial<ClubDetailPayload>;
  if (!body.club?.id) {
    return {
      ok: false,
      error: "클럽을 찾을 수 없어요.",
      code: "club_not_found",
      status: 404,
    };
  }

  return {
    ok: true,
    data: {
      club: body.club,
      membership: body.membership ?? null,
      join_request: body.join_request ?? null,
      pending_requests: Array.isArray(body.pending_requests)
        ? body.pending_requests
        : [],
      members: Array.isArray(body.members) ? body.members : [],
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

export async function joinClub(
  clubId: string,
  message?: string | null,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  const body =
    message && message.trim()
      ? { message: message.trim().slice(0, 120) }
      : {};
  return memberPost(`/api/clubs/${encodeURIComponent(clubId)}/join`, body);
}

export async function leaveClub(
  clubId: string,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(`/api/clubs/${encodeURIComponent(clubId)}/leave`);
}

export async function kickClubMember(
  clubId: string,
  userId: string,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(`/api/clubs/${encodeURIComponent(clubId)}/kick`, {
    userId,
  });
}

export async function setClubAdmin(
  clubId: string,
  userId: string,
  makeAdmin: boolean,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(`/api/clubs/${encodeURIComponent(clubId)}/admin`, {
    userId,
    makeAdmin,
  });
}

export async function delegateClubHost(
  clubId: string,
  newHostUserId: string,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(`/api/clubs/${encodeURIComponent(clubId)}/delegate`, {
    newHostUserId,
  });
}

export async function endClub(
  clubId: string,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(`/api/clubs/${encodeURIComponent(clubId)}/end`);
}

export async function resolveClubJoinRequest(
  clubId: string,
  requestId: string,
  approve: boolean,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(
    `/api/clubs/${encodeURIComponent(clubId)}/requests/${encodeURIComponent(requestId)}/resolve`,
    { approve },
  );
}

export async function cancelClubJoinRequest(
  clubId: string,
  requestId: string,
): Promise<ClubFetchResult<Record<string, unknown>>> {
  return memberPost(
    `/api/clubs/${encodeURIComponent(clubId)}/requests/${encodeURIComponent(requestId)}/cancel`,
  );
}

/** GET /api/clubs/[id]/messages — member JWT; no-store. */
export async function fetchClubMessages(
  clubId: string,
  opts?: {
    beforeCreatedAt?: string | null;
    beforeId?: string | null;
    limit?: number;
  },
): Promise<
  ClubFetchResult<{ messages: ClubChatMessage[]; limit: number }>
> {
  const accessToken = await readAccessToken(true);
  if (!accessToken) {
    return {
      ok: false,
      error: "로그인이 필요해요.",
      code: "club_not_authenticated",
      status: 401,
    };
  }

  const q = new URLSearchParams();
  if (opts?.beforeCreatedAt) q.set("before_created_at", opts.beforeCreatedAt);
  if (opts?.beforeId) q.set("before_id", opts.beforeId);
  if (opts?.limit) q.set("limit", String(opts.limit));
  const qs = q.toString();
  const path = `/api/clubs/${encodeURIComponent(clubId)}/messages${
    qs ? `?${qs}` : ""
  }`;

  let res: Response;
  try {
    res = await fetch(path, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 채팅을 불러오지 못했어요.",
      status: 0,
    };
  }

  if (!res.ok) {
    const err = await parseError(res);
    return { ok: false, error: err.error, code: err.code, status: res.status };
  }

  const body = (await res.json()) as {
    messages?: ClubChatMessage[];
    limit?: number;
  };
  return {
    ok: true,
    data: {
      messages: Array.isArray(body.messages) ? body.messages : [],
      limit: Number(body.limit) || 40,
    },
  };
}

/** POST /api/clubs/[id]/chat — member JWT; body 1–160. */
export async function sendClubChatMessage(
  clubId: string,
  body: string,
): Promise<ClubFetchResult<{ message: ClubChatMessage }>> {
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
    res = await fetch(`/api/clubs/${encodeURIComponent(clubId)}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ body }),
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      error: "네트워크 오류로 메시지를 보내지 못했어요.",
      status: 0,
    };
  }

  if (!res.ok) {
    const err = await parseError(res);
    return { ok: false, error: err.error, code: err.code, status: res.status };
  }

  const payload = (await res.json()) as { message?: ClubChatMessage };
  if (!payload.message?.id) {
    return {
      ok: false,
      error: "메시지를 보냈는지 확인할 수 없어요.",
      status: res.status,
    };
  }
  return { ok: true, data: { message: payload.message } };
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
