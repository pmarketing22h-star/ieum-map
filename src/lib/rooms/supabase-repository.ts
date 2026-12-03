import { getSupabaseAnonClient, hasSupabaseEnv } from "@/lib/supabase/client";
import type { CreateRoomInput, Room, RoomCategory, RoomRepository } from "./types";

export { hasSupabaseEnv };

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
  return {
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
  };
}

export class SupabaseRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    const { data, error } = await getSupabaseAnonClient()
      .from("rooms")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as RoomRow[]).map(rowToRoom);
  }

  async getRoom(id: string): Promise<Room | null> {
    const { data, error } = await getSupabaseAnonClient()
      .from("rooms")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? rowToRoom(data as RoomRow) : null;
  }

  async createRoom(input: CreateRoomInput): Promise<Room> {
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
    if (input.coverUrl) {
      payload.cover_url = input.coverUrl;
    }
    const { data, error } = await getSupabaseAnonClient()
      .from("rooms")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    return rowToRoom(data as RoomRow);
  }
}
