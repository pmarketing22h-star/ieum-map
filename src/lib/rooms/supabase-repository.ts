import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CreateRoomInput, Room, RoomCategory, RoomRepository } from "./types";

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
  };
}

export function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  );
}

function client(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
  );
}

export class SupabaseRoomRepository implements RoomRepository {
  async listRooms(): Promise<Room[]> {
    const { data, error } = await client()
      .from("rooms")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as RoomRow[]).map(rowToRoom);
  }

  async getRoom(id: string): Promise<Room | null> {
    const { data, error } = await client()
      .from("rooms")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? rowToRoom(data as RoomRow) : null;
  }

  async createRoom(input: CreateRoomInput): Promise<Room> {
    const payload = {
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
    const { data, error } = await client()
      .from("rooms")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    return rowToRoom(data as RoomRow);
  }
}
