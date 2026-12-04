import {
  getSupabaseAdminClient,
  hasSupabaseAdminEnv,
} from "@/lib/supabase/admin";
import { getSupabaseAnonClient, hasSupabaseEnv } from "@/lib/supabase/client";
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

/** Public columns only — never select host_token_hash for list/get. */
const PUBLIC_ROOM_COLUMNS =
  "id, name, topic, category, intro, lat, lng, created_at, created_by_nickname, occupant_count, cover_url";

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
  occupant_count: number | null;
  cover_url?: string | null;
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
    occupantCount: row.occupant_count ?? 1,
    coverUrl: row.cover_url ?? null,
  });
}

function buildCreatePayload(
  input: CreateRoomInput,
  hostTokenHash: string | null,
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
    occupant_count: 1,
  };
  if (hostTokenHash) {
    payload.host_token_hash = hostTokenHash;
  }
  if (input.coverUrl) {
    payload.cover_url = input.coverUrl;
  }
  return payload;
}

export class SupabaseRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    const { data, error } = await getSupabaseAnonClient()
      .from("rooms")
      .select(PUBLIC_ROOM_COLUMNS)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as RoomRow[]).map(rowToRoom);
  }

  async getRoom(id: string): Promise<Room | null> {
    const { data, error } = await getSupabaseAnonClient()
      .from("rooms")
      .select(PUBLIC_ROOM_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? rowToRoom(data as RoomRow) : null;
  }

  async createRoom(input: CreateRoomInput): Promise<CreateRoomResult> {
    const hostToken = generateHostToken();
    const hostTokenHash = hashHostToken(hostToken);
    const client = getSupabaseAnonClient();

    async function insertReturning(
      hash: string | null,
    ): Promise<{ room: Room; error?: undefined } | { room?: undefined; error: unknown }> {
      const payload = buildCreatePayload(input, hash);
      const primary = await client
        .from("rooms")
        .insert(payload)
        .select(PUBLIC_ROOM_COLUMNS)
        .single();
      if (!primary.error) {
        return { room: rowToRoom(primary.data as RoomRow) };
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
        const lean = await client
          .from("rooms")
          .insert(payload)
          .select(
            "id, name, topic, category, intro, lat, lng, created_at, created_by_nickname, occupant_count",
          )
          .single();
        if (!lean.error) {
          return {
            room: rowToRoom({
              ...(lean.data as RoomRow),
              cover_url: null,
            }),
          };
        }
        return { error: lean.error };
      }

      return { error: primary.error };
    }

    // Prefer issuing a host token. If Preview DB lacks migration 005, retry
    // without the column so room create keeps working (delete needs SQL).
    const withHash = await insertReturning(hostTokenHash);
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

    const legacy = await insertReturning(null);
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
