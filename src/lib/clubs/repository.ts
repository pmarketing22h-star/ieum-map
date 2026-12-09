import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isPixelAvatarConfig,
  normalizePixelAvatar,
} from "@/lib/avatar/random";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { createClubAnonClient, createClubUserClient } from "./client";
import { mapClubError } from "./errors";
import type {
  ClubChatMessage,
  ClubDetail,
  ClubJoinRequestState,
  ClubListQuery,
  ClubMemberRole,
  ClubMemberView,
  ClubMembershipState,
  ClubMineCard,
  ClubPendingJoinItem,
  ClubPublicCard,
  CreateClubInput,
} from "./types";

const PUBLIC_CLUB_COLS =
  "id, name, intro, region_sido, region_sigungu, join_mode, capacity, member_count, status, cover_interest_slug, created_at";

const MEMBER_EXTRA_COLS = "host_user_id, updated_at, ended_at";

type TagRow = { tag_slug: string; sort_order: number | null };

function sortTags(tags: TagRow[] | null | undefined): string[] {
  const rows = [...(tags ?? [])];
  rows.sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.tag_slug.localeCompare(b.tag_slug),
  );
  return rows
    .map((t) => String(t.tag_slug ?? "").trim())
    .filter(Boolean)
    .slice(0, 3);
}

function mapPublicCard(
  row: Record<string, unknown>,
  tags: TagRow[] | null | undefined,
): ClubPublicCard {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    intro: String(row.intro ?? ""),
    region_sido: String(row.region_sido ?? ""),
    region_sigungu:
      row.region_sigungu == null ? null : String(row.region_sigungu),
    join_mode: String(row.join_mode ?? ""),
    capacity: Number(row.capacity) || 0,
    member_count: Number(row.member_count) || 0,
    status: String(row.status ?? ""),
    cover_interest_slug:
      row.cover_interest_slug == null
        ? null
        : String(row.cover_interest_slug),
    created_at: String(row.created_at ?? ""),
    interest_tags: sortTags(tags),
  };
}

function clientFor(
  accessToken: string | null,
): SupabaseClient {
  return accessToken
    ? createClubUserClient(accessToken)
    : createClubAnonClient();
}

type PublicProfileRow = {
  user_id: string;
  nickname: string | null;
  avatar_json: unknown;
};

async function loadPublicProfiles(
  sb: SupabaseClient,
  userIds: string[],
): Promise<Map<string, { nickname: string; avatar: PixelAvatarConfig | null }>> {
  const out = new Map<
    string,
    { nickname: string; avatar: PixelAvatarConfig | null }
  >();
  const unique = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return out;

  const { data, error } = await sb
    .from("profiles_public")
    .select("user_id, nickname, avatar_json")
    .in("user_id", unique);
  if (error || !data) return out;

  for (const raw of data as PublicProfileRow[]) {
    const userId = String(raw.user_id ?? "").trim();
    const nickname = String(raw.nickname ?? "").trim().slice(0, 16);
    if (!userId || !nickname) continue;
    const avatar = isPixelAvatarConfig(raw.avatar_json)
      ? normalizePixelAvatar(raw.avatar_json)
      : null;
    out.set(userId, { nickname, avatar });
  }
  return out;
}

export type ClubRpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ReturnType<typeof mapClubError> };

async function callRpc<T>(
  sb: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<ClubRpcResult<T>> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    return { ok: false, error: mapClubError(error) };
  }
  return { ok: true, data: data as T };
}

function roleSortRank(role: string): number {
  if (role === "host") return 0;
  if (role === "admin") return 1;
  return 2;
}

export async function listClubs(opts: {
  query: ClubListQuery;
  accessToken: string | null;
  userId: string | null;
}): Promise<
  | {
      ok: true;
      clubs: ClubPublicCard[] | ClubMineCard[];
      pending_requests: ClubPendingJoinItem[];
      page: number;
      limit: number;
    }
  | { ok: false; error: ReturnType<typeof mapClubError> }
> {
  try {
    const sb = clientFor(opts.accessToken);
    const { query } = opts;
    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;

    let mineIds: string[] | null = null;
    const membershipByClub = new Map<string, ClubMembershipState>();
    let pending_requests: ClubPendingJoinItem[] = [];

    if (query.mine) {
      if (!opts.userId || !opts.accessToken) {
        return {
          ok: false,
          error: mapClubError({ message: "club_not_authenticated" }),
        };
      }
      const { data: memberships, error: memErr } = await sb
        .from("club_members")
        .select("club_id, role, joined_at")
        .eq("user_id", opts.userId)
        .limit(50);
      if (memErr) {
        return { ok: false, error: mapClubError(memErr) };
      }
      for (const raw of memberships ?? []) {
        const r = raw as { club_id: string; role: string; joined_at: string };
        const clubId = String(r.club_id ?? "").trim();
        if (!clubId) continue;
        membershipByClub.set(clubId, {
          role: String(r.role ?? "member"),
          joined_at: String(r.joined_at ?? ""),
        });
      }
      mineIds = [...membershipByClub.keys()];

      // Own pending join requests (RLS: select own) + public club cards.
      const { data: pendingRows, error: pendingErr } = await sb
        .from("club_join_requests")
        .select("id, status, message, created_at, resolved_at, club_id")
        .eq("user_id", opts.userId)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(10);
      if (pendingErr) {
        return { ok: false, error: mapClubError(pendingErr) };
      }
      const pendingClubIds = [
        ...new Set(
          (pendingRows ?? [])
            .map((r) => String((r as { club_id: string }).club_id ?? "").trim())
            .filter(Boolean),
        ),
      ];
      const pendingClubById = new Map<string, ClubPublicCard>();
      if (pendingClubIds.length > 0) {
        const { data: pendingClubs, error: pcErr } = await sb
          .from("clubs")
          .select(
            `${PUBLIC_CLUB_COLS}, club_interest_tags(tag_slug, sort_order)`,
          )
          .in("id", pendingClubIds)
          .eq("status", "active");
        if (pcErr) {
          return { ok: false, error: mapClubError(pcErr) };
        }
        for (const raw of pendingClubs ?? []) {
          const row = raw as unknown as Record<string, unknown>;
          const tags = row.club_interest_tags as TagRow[] | null;
          const card = mapPublicCard(row, tags);
          pendingClubById.set(card.id, card);
        }
      }
      pending_requests = (pendingRows ?? [])
        .map((raw) => {
          const r = raw as Record<string, unknown>;
          const clubId = String(r.club_id ?? "").trim();
          const club = pendingClubById.get(clubId);
          if (!club) return null;
          return {
            request: {
              id: String(r.id ?? ""),
              status: String(r.status ?? "pending"),
              message: r.message == null ? null : String(r.message),
              created_at: String(r.created_at ?? ""),
              resolved_at:
                r.resolved_at == null ? null : String(r.resolved_at),
            },
            club,
          } satisfies ClubPendingJoinItem;
        })
        .filter((row): row is ClubPendingJoinItem => Boolean(row));

      if (mineIds.length === 0) {
        return {
          ok: true,
          clubs: [],
          pending_requests,
          page: query.page,
          limit: query.limit,
        };
      }
    }

    // Nested tags; filter by tag via inner join when needed.
    const tagSelect = query.tag
      ? "club_interest_tags!inner(tag_slug, sort_order)"
      : "club_interest_tags(tag_slug, sort_order)";

    let q = sb
      .from("clubs")
      .select(`${PUBLIC_CLUB_COLS}, ${tagSelect}`)
      .order("created_at", { ascending: false })
      .range(from, to);

    // Explore lists: active only. Mine: include ended memberships (RLS allows).
    if (!query.mine) {
      q = q.eq("status", "active");
    }

    if (mineIds) {
      q = q.in("id", mineIds);
    }
    if (query.region_sido) {
      q = q.eq("region_sido", query.region_sido);
    }
    if (query.join_mode) {
      q = q.eq("join_mode", query.join_mode);
    }
    if (query.tag) {
      q = q.eq("club_interest_tags.tag_slug", query.tag);
    }
    if (query.q) {
      // Escape LIKE wildcards lightly — PostgREST filter.
      const safe = query.q.replace(/[%_,]/g, "");
      if (safe) {
        q = q.or(`name.ilike.%${safe}%,intro.ilike.%${safe}%`);
      }
    }

    const { data, error } = await q;
    if (error) {
      return { ok: false, error: mapClubError(error) };
    }

    const clubs: Array<ClubPublicCard | ClubMineCard> = [];
    for (const raw of data ?? []) {
      const row = raw as unknown as Record<string, unknown>;
      const tags = row.club_interest_tags as TagRow[] | null;
      const card = mapPublicCard(row, tags);
      if (query.mine) {
        const membership = membershipByClub.get(card.id);
        if (!membership) continue;
        clubs.push({ ...card, membership });
      } else {
        clubs.push(card);
      }
    }

    if (query.mine) {
      clubs.sort((a, b) => {
        const am = (a as ClubMineCard).membership;
        const bm = (b as ClubMineCard).membership;
        const aEnded = a.status === "ended" ? 1 : 0;
        const bEnded = b.status === "ended" ? 1 : 0;
        if (aEnded !== bEnded) return aEnded - bEnded;
        const rr = roleSortRank(String(am.role)) - roleSortRank(String(bm.role));
        if (rr !== 0) return rr;
        return String(bm.joined_at).localeCompare(String(am.joined_at));
      });
    }

    return {
      ok: true,
      clubs,
      pending_requests,
      page: query.page,
      limit: query.limit,
    };
  } catch (e) {
    return { ok: false, error: mapClubError(e) };
  }
}

export async function getClubDetail(opts: {
  clubId: string;
  accessToken: string | null;
  userId: string | null;
}): Promise<
  | {
      ok: true;
      club: ClubDetail;
      membership: ClubMembershipState | null;
      join_request: ClubJoinRequestState | null;
      pending_requests: ClubJoinRequestState[];
      /** Non-empty only when caller is a club member (RLS roster). */
      members: ClubMemberView[];
    }
  | { ok: false; error: ReturnType<typeof mapClubError> }
> {
  try {
    const isAuthed = Boolean(opts.accessToken && opts.userId);
    const sb = clientFor(opts.accessToken);

    // Public card first (anon-safe columns). Member extras fetched separately —
    // host_user_id is not granted to anon.
    const { data, error } = await sb
      .from("clubs")
      .select(
        `${PUBLIC_CLUB_COLS}, club_interest_tags(tag_slug, sort_order)`,
      )
      .eq("id", opts.clubId)
      .maybeSingle();

    if (error) {
      return { ok: false, error: mapClubError(error) };
    }
    if (!data) {
      return {
        ok: false,
        error: mapClubError({ message: "club_not_found" }),
      };
    }

    const row = data as unknown as Record<string, unknown>;
    const tags = row.club_interest_tags as TagRow[] | null;
    const club: ClubDetail = mapPublicCard(row, tags);

    if (isAuthed && opts.accessToken) {
      const { data: extras, error: extraErr } = await createClubUserClient(
        opts.accessToken,
      )
        .from("clubs")
        .select(MEMBER_EXTRA_COLS)
        .eq("id", opts.clubId)
        .maybeSingle();
      if (extraErr) {
        return { ok: false, error: mapClubError(extraErr) };
      }
      if (extras) {
        const ex = extras as unknown as Record<string, unknown>;
        club.host_user_id =
          ex.host_user_id == null ? null : String(ex.host_user_id);
        club.updated_at =
          ex.updated_at == null ? null : String(ex.updated_at);
        club.ended_at = ex.ended_at == null ? null : String(ex.ended_at);
      }
    }

    let membership: ClubMembershipState | null = null;
    let join_request: ClubJoinRequestState | null = null;
    let pending_requests: ClubJoinRequestState[] = [];
    let members: ClubMemberView[] = [];

    if (isAuthed && opts.userId && opts.accessToken) {
      const userSb = createClubUserClient(opts.accessToken);
      const { data: mem } = await userSb
        .from("club_members")
        .select("role, joined_at")
        .eq("club_id", opts.clubId)
        .eq("user_id", opts.userId)
        .maybeSingle();
      if (mem) {
        membership = {
          role: String((mem as { role: string }).role),
          joined_at: String((mem as { joined_at: string }).joined_at),
        };
      }

      const { data: ownReq } = await userSb
        .from("club_join_requests")
        .select("id, status, message, created_at, resolved_at")
        .eq("club_id", opts.clubId)
        .eq("user_id", opts.userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (ownReq) {
        const r = ownReq as Record<string, unknown>;
        join_request = {
          id: String(r.id),
          status: String(r.status),
          message: r.message == null ? null : String(r.message),
          created_at: String(r.created_at),
          resolved_at: r.resolved_at == null ? null : String(r.resolved_at),
        };
      }

      // Roster only when caller is a club member — guests/non-members never see UUIDs.
      if (membership) {
        const { data: roster, error: rosterErr } = await userSb
          .from("club_members")
          .select("user_id, role, joined_at")
          .eq("club_id", opts.clubId)
          .order("joined_at", { ascending: true })
          .limit(100);
        if (rosterErr) {
          return { ok: false, error: mapClubError(rosterErr) };
        }
        const rosterRows = (roster ?? []) as Array<{
          user_id: string;
          role: string;
          joined_at: string;
        }>;
        const profiles = await loadPublicProfiles(
          userSb,
          rosterRows.map((r) => r.user_id),
        );
        const roleRank = (role: string) =>
          role === "host" ? 0 : role === "admin" ? 1 : 2;
        members = rosterRows
          .map((r) => {
            const profile = profiles.get(String(r.user_id));
            return {
              user_id: String(r.user_id),
              role: String(r.role),
              joined_at: String(r.joined_at),
              nickname: profile?.nickname || "멤버",
              avatar: profile?.avatar ?? null,
            } satisfies ClubMemberView;
          })
          .sort(
            (a, b) =>
              roleRank(String(a.role)) - roleRank(String(b.role)) ||
              a.joined_at.localeCompare(b.joined_at),
          );
      }

      if (
        membership &&
        (membership.role === "host" || membership.role === "admin")
      ) {
        const { data: pending } = await userSb
          .from("club_join_requests")
          .select("id, status, message, created_at, resolved_at, user_id")
          .eq("club_id", opts.clubId)
          .eq("status", "pending")
          .order("created_at", { ascending: true })
          .limit(50);
        const pendingRows = (pending ?? []).map((raw) => {
          const r = raw as Record<string, unknown>;
          return {
            id: String(r.id),
            status: String(r.status),
            message: r.message == null ? null : String(r.message),
            created_at: String(r.created_at),
            resolved_at:
              r.resolved_at == null ? null : String(r.resolved_at),
            user_id: r.user_id == null ? undefined : String(r.user_id),
          } as ClubJoinRequestState;
        });
        const requesterIds = pendingRows
          .map((r) => r.user_id)
          .filter((id): id is string => Boolean(id));
        const profiles = await loadPublicProfiles(userSb, requesterIds);
        pending_requests = pendingRows.map((r) => {
          if (!r.user_id) return r;
          const profile = profiles.get(r.user_id);
          return {
            ...r,
            nickname: profile?.nickname ?? null,
            avatar: profile?.avatar ?? null,
          };
        });
      }
    }

    return {
      ok: true,
      club,
      membership,
      join_request,
      pending_requests,
      members,
    };
  } catch (e) {
    return { ok: false, error: mapClubError(e) };
  }
}

export async function rpcCreateClub(
  accessToken: string,
  input: CreateClubInput,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "create_club", {
    p_name: input.name,
    p_intro: input.intro,
    p_region_sido: input.region_sido,
    p_region_sigungu: input.region_sigungu,
    p_join_mode: input.join_mode,
    p_capacity: input.capacity,
    p_tag_slugs: input.tag_slugs,
    p_cover_interest_slug: input.cover_interest_slug,
  });
}

export async function rpcJoinOpen(
  accessToken: string,
  clubId: string,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "join_club_open", { p_club_id: clubId });
}

export async function rpcRequestJoin(
  accessToken: string,
  clubId: string,
  message: string | null,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "request_club_join", {
    p_club_id: clubId,
    p_message: message,
  });
}

export async function rpcResolveJoinRequest(
  accessToken: string,
  requestId: string,
  approve: boolean,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "resolve_club_join_request", {
    p_request_id: requestId,
    p_approve: approve,
  });
}

export async function rpcCancelJoinRequest(
  accessToken: string,
  requestId: string,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "cancel_club_join_request", {
    p_request_id: requestId,
  });
}

export async function rpcLeaveClub(
  accessToken: string,
  clubId: string,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "leave_club", { p_club_id: clubId });
}

export async function rpcKickMember(
  accessToken: string,
  clubId: string,
  userId: string,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "kick_club_member", {
    p_club_id: clubId,
    p_user_id: userId,
  });
}

export async function rpcDelegateHost(
  accessToken: string,
  clubId: string,
  newHostUserId: string,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "delegate_club_host", {
    p_club_id: clubId,
    p_new_host_user_id: newHostUserId,
  });
}

export async function rpcSetAdmin(
  accessToken: string,
  clubId: string,
  userId: string,
  makeAdmin: boolean,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "set_club_admin", {
    p_club_id: clubId,
    p_user_id: userId,
    p_make_admin: makeAdmin,
  });
}

export async function rpcEndClub(
  accessToken: string,
  clubId: string,
): Promise<ClubRpcResult<Record<string, unknown>>> {
  const sb = createClubUserClient(accessToken);
  return callRpc(sb, "end_club", { p_club_id: clubId });
}

/** Resolve join mode for /join without trusting client. */
export async function fetchClubJoinMode(
  accessToken: string,
  clubId: string,
): Promise<
  | { ok: true; join_mode: string; status: string }
  | { ok: false; error: ReturnType<typeof mapClubError> }
> {
  try {
    const sb = createClubUserClient(accessToken);
    const { data, error } = await sb
      .from("clubs")
      .select("join_mode, status")
      .eq("id", clubId)
      .maybeSingle();
    if (error) return { ok: false, error: mapClubError(error) };
    if (!data) {
      return { ok: false, error: mapClubError({ message: "club_not_found" }) };
    }
    return {
      ok: true,
      join_mode: String((data as { join_mode: string }).join_mode),
      status: String((data as { status: string }).status),
    };
  } catch (e) {
    return { ok: false, error: mapClubError(e) };
  }
}

type ClubMessageRpcRow = {
  id?: unknown;
  club_id?: unknown;
  sender_user_id?: unknown;
  body?: unknown;
  created_at?: unknown;
};

function parseRpcMessageRows(raw: unknown): ClubMessageRpcRow[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as ClubMessageRpcRow[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as ClubMessageRpcRow[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function loadMemberRoles(
  sb: SupabaseClient,
  clubId: string,
  userIds: string[],
): Promise<Map<string, ClubMemberRole | string>> {
  const out = new Map<string, ClubMemberRole | string>();
  const unique = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return out;

  const { data, error } = await sb
    .from("club_members")
    .select("user_id, role")
    .eq("club_id", clubId)
    .in("user_id", unique);
  if (error || !data) return out;

  for (const row of data as Array<{ user_id?: unknown; role?: unknown }>) {
    const userId = String(row.user_id ?? "").trim();
    const role = String(row.role ?? "").trim();
    if (!userId || !role) continue;
    out.set(userId, role);
  }
  return out;
}

async function enrichClubMessages(
  sb: SupabaseClient,
  clubId: string,
  rows: ClubMessageRpcRow[],
): Promise<ClubChatMessage[]> {
  const senderIds = rows
    .map((r) =>
      r.sender_user_id == null ? "" : String(r.sender_user_id).trim(),
    )
    .filter(Boolean);
  const [profiles, roles] = await Promise.all([
    loadPublicProfiles(sb, senderIds),
    loadMemberRoles(sb, clubId, senderIds),
  ]);

  return rows.map((row) => {
    const id = String(row.id ?? "").trim();
    const sender =
      row.sender_user_id == null
        ? null
        : String(row.sender_user_id).trim() || null;
    const profile = sender ? profiles.get(sender) : undefined;
    return {
      id,
      club_id: String(row.club_id ?? clubId),
      sender_user_id: sender,
      body: String(row.body ?? ""),
      created_at: String(row.created_at ?? ""),
      nickname: profile?.nickname?.trim() || (sender ? "탈퇴한 회원" : "알 수 없음"),
      avatar: profile?.avatar ?? null,
      role: sender ? (roles.get(sender) ?? null) : null,
    };
  });
}

export async function rpcListClubMessages(
  accessToken: string,
  clubId: string,
  opts?: {
    beforeCreatedAt?: string | null;
    beforeId?: string | null;
    limit?: number;
  },
): Promise<
  | { ok: true; messages: ClubChatMessage[]; limit: number }
  | { ok: false; error: ReturnType<typeof mapClubError> }
> {
  try {
    const sb = createClubUserClient(accessToken);
    const limit = Math.min(50, Math.max(1, opts?.limit ?? 40));
    const result = await callRpc<{
      club_id?: string;
      messages?: unknown;
      limit?: number;
    }>(sb, "list_club_messages", {
      p_club_id: clubId,
      p_before_created_at: opts?.beforeCreatedAt ?? null,
      p_before_id: opts?.beforeId ?? null,
      p_limit: limit,
    });
    if (!result.ok) return result;

    const rows = parseRpcMessageRows(result.data?.messages);
    const messages = await enrichClubMessages(sb, clubId, rows);
    return {
      ok: true,
      messages,
      limit: Number(result.data?.limit) || limit,
    };
  } catch (e) {
    return { ok: false, error: mapClubError(e) };
  }
}

export async function rpcSendClubMessage(
  accessToken: string,
  clubId: string,
  body: string,
): Promise<
  | { ok: true; message: ClubChatMessage }
  | { ok: false; error: ReturnType<typeof mapClubError> }
> {
  try {
    const sb = createClubUserClient(accessToken);
    const result = await callRpc<ClubMessageRpcRow>(sb, "send_club_message", {
      p_club_id: clubId,
      p_body: body,
    });
    if (!result.ok) return result;

    const [enriched] = await enrichClubMessages(sb, clubId, [result.data]);
    if (!enriched?.id) {
      return {
        ok: false,
        error: mapClubError({ message: "club_unknown" }),
      };
    }
    return { ok: true, message: enriched };
  } catch (e) {
    return { ok: false, error: mapClubError(e) };
  }
}
