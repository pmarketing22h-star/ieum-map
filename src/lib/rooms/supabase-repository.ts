import {
  getSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { getSupabaseAnonClient, hasSupabaseEnv } from "@/lib/supabase/client";
import { normalizeRoomInterestSlugs } from "@/lib/matching";
import {
  generateHostToken,
  hashHostToken,
  verifyHostToken,
} from "./host-token-crypto";
import { isMissingHostTokenHashColumnError } from "./host-token-schema";
import type {
  CreateRoomInput,
  CreateRoomResult,
  DeleteRoomResult,
  Room,
  RoomCategory,
  RoomRepository,
} from "./types";
import { toPublicRoom } from "./types";

export { hasSupabaseEnv };
export { isMissingHostTokenHashColumnError } from "./host-token-schema";

/**
 * Phase 5.4.5.1 / 5.5.3 C Rollback A (app-only feature off for UUID stamp):
 * Set false to stop stamping rooms.created_by_user_id.
 * Create INSERT still uses service_role for guest+member (hash + anti-bypass).
 * SQL anti-forge must stay — do NOT restore client INSERT. UUID rows preserved.
 */
export const STAMP_ROOM_CREATOR_USER_ID = true;

/** Public columns only — never select host_token_hash for list/get. */
const PUBLIC_ROOM_COLUMNS =
  "id, name, topic, category, intro, lat, lng, created_at, created_by_nickname, occupant_count, cover_url";

/** After SQL 008 — includes creator Auth UUID for live profile display. */
const PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID =
  "id, name, topic, category, intro, lat, lng, created_at, created_by_nickname, created_by_user_id, occupant_count, cover_url";

/** Phase 6.1 + SQL 012 — optional interest_slugs (max 3). */
const PUBLIC_ROOM_COLUMNS_WITH_INTERESTS = `${PUBLIC_ROOM_COLUMNS}, interest_slugs`;
const PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID_AND_INTERESTS = `${PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID}, interest_slugs`;

interface RoomRow {
  id: string;
  name: string;
  topic: string;
  category: RoomCategory;
  intro: string;
  lat: number;
  lng: number;
  created_at: string;
  created_by_nickname: string;
  created_by_user_id?: string | null;
  occupant_count: number | null;
  cover_url?: string | null;
  interest_slugs?: string[] | null;
}

function errorBlob(error: unknown): string {
  return [
    (error as { message?: string })?.message,
    (error as { details?: string })?.details,
    (error as { hint?: string })?.hint,
    (error as { code?: string })?.code,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function isMissingCreatorUserIdColumnError(error: unknown): boolean {
  const text = errorBlob(error);
  return (
    text.includes("created_by_user_id") ||
    (text.includes("schema cache") && text.includes("created_by"))
  );
}

function isMissingInterestSlugsColumnError(error: unknown): boolean {
  const text = errorBlob(error);
  return (
    text.includes("interest_slugs") ||
    (text.includes("schema cache") && text.includes("interest"))
  );
}

function rowToRoom(row: RoomRow): Room {
  return toPublicRoom({
    id: row.id,
    name: row.name,
    topic: row.topic,
    category: row.category,
    intro: row.intro,
    lat: row.lat,
    lng: row.lng,
    createdAt: row.created_at,
    createdByNickname: row.created_by_nickname,
    createdByUserId: row.created_by_user_id ?? null,
    occupantCount: row.occupant_count ?? 1,
    coverUrl: row.cover_url ?? null,
    interestSlugs: normalizeRoomInterestSlugs(row.interest_slugs ?? []),
  });
}

/**
 * Server-built INSERT payload only. Never copies arbitrary client keys.
 * occupant_count is always 1 (DB default compat) — NOT live Presence occupancy.
 */
function buildCreatePayload(
  input: CreateRoomInput,
  hostTokenHash: string | null,
  opts?: { includeCreatorUserId?: boolean },
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: input.name.trim(),
    topic: input.topic.trim(),
    category: input.category,
    intro: input.intro.trim(),
    lat: input.lat,
    lng: input.lng,
    created_by_nickname:
      (input.createdByNickname ?? "게스트").trim() || "게스트",
    // Cosmetic DB default — map mint glow uses Presence, not this column.
    occupant_count: 1,
  };
  if (opts?.includeCreatorUserId !== false && input.createdByUserId) {
    payload.created_by_user_id = input.createdByUserId;
  }
  if (hostTokenHash) {
    payload.host_token_hash = hostTokenHash;
  }
  if (input.coverUrl) {
    payload.cover_url = input.coverUrl;
  }
  const tags = normalizeRoomInterestSlugs(input.interestSlugs);
  if (tags.length) {
    payload.interest_slugs = tags;
  }
  return payload;
}

/** Prefer richest public select; degrade when SQL 012 / 008 not applied. */
const ROOM_SELECT_CANDIDATES = [
  PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID_AND_INTERESTS,
  PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID,
  PUBLIC_ROOM_COLUMNS_WITH_INTERESTS,
  PUBLIC_ROOM_COLUMNS,
] as const;

function shouldRetryRoomSelect(error: unknown): boolean {
  return (
    isMissingInterestSlugsColumnError(error) ||
    isMissingCreatorUserIdColumnError(error)
  );
}

export class SupabaseRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    const client = getSupabaseAnonClient();
    let lastError: unknown = null;
    for (const cols of ROOM_SELECT_CANDIDATES) {
      const res = await client
        .from("rooms")
        .select(cols)
        .order("created_at", { ascending: true });
      if (!res.error) {
        return ((res.data ?? []) as unknown as RoomRow[]).map(rowToRoom);
      }
      lastError = res.error;
      if (!shouldRetryRoomSelect(res.error)) throw res.error;
    }
    throw lastError;
  }

  async getRoom(id: string): Promise<Room | null> {
    const client = getSupabaseAnonClient();
    let lastError: unknown = null;
    for (const cols of ROOM_SELECT_CANDIDATES) {
      const res = await client
        .from("rooms")
        .select(cols)
        .eq("id", id)
        .maybeSingle();
      if (!res.error) {
        return res.data
          ? rowToRoom(res.data as unknown as RoomRow)
          : null;
      }
      lastError = res.error;
      if (!shouldRetryRoomSelect(res.error)) throw res.error;
    }
    throw lastError;
  }

  async createRoom(input: CreateRoomInput): Promise<CreateRoomResult> {
    /**
     * Phase 5.5.3 C — ALL creates (guest + member) use service_role INSERT.
     * Removes anon PostgREST create path from the app. Works before and after
     * SQL 009 (009 revokes client INSERT). Never import admin client in browser.
     */
    if (!hasSupabaseAdminEnv()) {
      throw new Error(
        "Supabase 연결이 필요합니다 (server admin env for room create).",
      );
    }
    const writeClient = getSupabaseAdminClient();
    const hostToken = generateHostToken();
    const hostTokenHash = hashHostToken(hostToken);
    const stampUid =
      STAMP_ROOM_CREATOR_USER_ID && Boolean(input.createdByUserId);

    async function insertReturning(
      hash: string | null,
      includeCreatorUserId: boolean,
      includeInterestSlugs: boolean,
    ): Promise<{ room: Room; error?: undefined } | { room?: undefined; error: unknown }> {
      const payload = buildCreatePayload(input, hash, { includeCreatorUserId });
      if (!includeInterestSlugs) {
        delete payload.interest_slugs;
      }
      // Explicit public cols only — never select host_token_hash into API shape.
      let selectCols: string;
      if (includeCreatorUserId && includeInterestSlugs) {
        selectCols = PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID_AND_INTERESTS;
      } else if (includeCreatorUserId) {
        selectCols = PUBLIC_ROOM_COLUMNS_WITH_CREATOR_UID;
      } else if (includeInterestSlugs) {
        selectCols = PUBLIC_ROOM_COLUMNS_WITH_INTERESTS;
      } else {
        selectCols = PUBLIC_ROOM_COLUMNS;
      }
      const primary = await writeClient
        .from("rooms")
        .insert(payload)
        .select(selectCols)
        .single();
      if (!primary.error) {
        return { room: rowToRoom(primary.data as unknown as RoomRow) };
      }

      if (
        includeInterestSlugs &&
        isMissingInterestSlugsColumnError(primary.error)
      ) {
        console.warn(
          "[ieum-rooms] interest_slugs column missing; creating room without tags. Apply supabase/drafts/012_room_interest_slugs_phase61.sql after approval.",
        );
        return insertReturning(hash, includeCreatorUserId, false);
      }

      if (
        includeCreatorUserId &&
        isMissingCreatorUserIdColumnError(primary.error)
      ) {
        return insertReturning(hash, false, includeInterestSlugs);
      }

      // Schema lag: select listed cover_url before migration 004 — retry leaner.
      const errText = [
        (primary.error as { message?: string }).message,
        (primary.error as { details?: string }).details,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (errText.includes("cover_url")) {
        const leanPayload = { ...payload };
        delete leanPayload.interest_slugs;
        const lean = await writeClient
          .from("rooms")
          .insert(leanPayload)
          .select(
            "id, name, topic, category, intro, lat, lng, created_at, created_by_nickname, occupant_count",
          )
          .single();
        if (!lean.error) {
          return {
            room: rowToRoom({
              ...(lean.data as RoomRow),
              cover_url: null,
              interest_slugs: [],
            }),
          };
        }
        return { error: lean.error };
      }

      return { error: primary.error };
    }

    // Prefer issuing a host token. If Preview DB lacks migration 005, retry
    // without the column so room create keeps working (delete needs SQL).
    const withHash = await insertReturning(hostTokenHash, stampUid, true);
    if (withHash.room) {
      return { room: withHash.room, hostToken };
    }

    if (!isMissingHostTokenHashColumnError(withHash.error)) {
      throw withHash.error;
    }

    console.error(
      "[ieum-rooms] host_token_hash column missing; creating room without host token. Apply supabase/migrations/005_room_host_token.sql on this Supabase project to enable host delete.",
      withHash.error,
    );

    const legacy = await insertReturning(null, stampUid, true);
    if (!legacy.room) throw legacy.error;

    return {
      room: legacy.room,
      // No hash stored → delete cannot verify; omit plaintext token.
      // Client must NOT assumeHost / show 「방 삭제」 without a real token.
      hostToken: "",
      hostTokenOmitReason: "missing_host_token_hash_column",
    };
  }

  async deleteRoom(id: string, hostToken: string): Promise<DeleteRoomResult> {
    if (!hasSupabaseAdminEnv()) {
      return { ok: false, reason: "unavailable" };
    }
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("rooms")
      .select("id, name, topic, category, intro, lat, lng, created_at, created_by_nickname, occupant_count, cover_url, host_token_hash")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return { ok: false, reason: "not_found" };

    const row = data as RoomRow & { host_token_hash?: string | null };
    if (!row.host_token_hash) {
      return { ok: false, reason: "no_host_token" };
    }
    if (!verifyHostToken(hostToken, row.host_token_hash)) {
      return { ok: false, reason: "forbidden" };
    }

    const room = rowToRoom(row);
    const coverUrl = row.cover_url ?? null;

    // DB first (source of truth). Messages have no FK — clean in same request.
    const { error: roomDeleteError } = await admin
      .from("rooms")
      .delete()
      .eq("id", id);
    if (roomDeleteError) throw roomDeleteError;

    const { error: messagesError } = await admin
      .from("messages")
      .delete()
      .eq("room_id", id);
    if (messagesError) {
      // Room already gone — log and continue (orphan messages are better than resurrecting the room).
      console.error(
        "[ieum-rooms] messages bulk delete after room delete failed",
        messagesError,
      );
    }

    return { ok: true, room, coverUrl };
  }
}
