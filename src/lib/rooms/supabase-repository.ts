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
      host_token_hash: hostTokenHash,
    };
    if (input.coverUrl) {
      payload.cover_url = input.coverUrl;
    }
    // Insert may return host_token_hash if select("*"); use public columns only.
    const { data, error } = await getSupabaseAnonClient()
      .from("rooms")
      .insert(payload)
      .select(PUBLIC_ROOM_COLUMNS)
      .single();
    if (error) throw error;
    return {
      room: rowToRoom(data as RoomRow),
      hostToken,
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
