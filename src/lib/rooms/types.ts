export type RoomCategory =
  | "K-POP / 아이돌"
  | "패션 / 디자인"
  | "음악 / 영화"
  | "스포츠"
  | "일상 / 취미"
  | "자유 주제";

export const ROOM_CATEGORIES: RoomCategory[] = [
  "K-POP / 아이돌",
  "패션 / 디자인",
  "음악 / 영화",
  "스포츠",
  "일상 / 취미",
  "자유 주제",
];

/** Public room shape — never includes hostToken or hostTokenHash. */
export interface Room {
  id: string;
  name: string;
  topic: string;
  category: RoomCategory;
  intro: string;
  lat: number;
  lng: number;
  createdAt: string;
  createdByNickname: string;
  /**
   * Auth UUID of creator when known (Phase 5.4.2 + SQL 008).
   * Prefer profiles_public nickname for display; keep createdByNickname as fallback.
   */
  createdByUserId?: string | null;
  /** Mock occupant count until Supabase presence lands */
  occupantCount: number;
  /** Public cover image URL; null/undefined = wave placeholder */
  coverUrl?: string | null;
  /**
   * Phase 6.1 — optional interest_tags slugs (max 3). Empty/absent = untagged
   * (back-compat). Public room tags only — never other members' interests.
   */
  interestSlugs?: string[];
}

/**
 * Persistence-only fields. Hash may live in DB / file store but must be
 * stripped before any list/get API response.
 */
export interface StoredRoom extends Room {
  hostTokenHash?: string | null;
}

export interface CreateRoomInput {
  name: string;
  topic: string;
  category: RoomCategory;
  intro: string;
  lat: number;
  lng: number;
  createdByNickname?: string;
  /**
   * Server-verified only. Clients may omit; API sets from Auth JWT.
   * Never trust a client-supplied UUID without verification.
   */
  createdByUserId?: string | null;
  /** Optional cover set at create (option B — no UPDATE grant needed) */
  coverUrl?: string | null;
  /** Optional interest tags (max 3). Omitted/empty = untagged room. */
  interestSlugs?: string[];
}

/** Why create omitted a host token (delete UI stays hidden until schema is ready). */
export type HostTokenOmitReason = "missing_host_token_hash_column";

/** Create returns plaintext host token once; never again on GET. */
export interface CreateRoomResult {
  room: Room;
  hostToken: string;
  /** Set when hostToken is empty because Preview DB lacks migration 005. */
  hostTokenOmitReason?: HostTokenOmitReason;
}

export type DeleteRoomFailureReason =
  | "not_found"
  | "forbidden"
  | "no_host_token"
  | "unavailable";

export type DeleteRoomResult =
  | {
      ok: true;
      /** Snapshot before delete (for Storage cleanup). */
      room: Room;
      coverUrl: string | null;
    }
  | { ok: false; reason: DeleteRoomFailureReason };

export interface RoomRepository {
  listRooms(): Promise<Room[]>;
  getRoom(id: string): Promise<Room | null>;
  createRoom(input: CreateRoomInput): Promise<CreateRoomResult>;
  deleteRoom(id: string, hostToken: string): Promise<DeleteRoomResult>;
}

export function isRoomCategory(value: string): value is RoomCategory {
  return (ROOM_CATEGORIES as string[]).includes(value);
}

/** Strip any accidental host hash fields from a stored record. */
export function toPublicRoom(room: Room | StoredRoom): Room {
  return {
    id: room.id,
    name: room.name,
    topic: room.topic,
    category: room.category,
    intro: room.intro,
    lat: room.lat,
    lng: room.lng,
    createdAt: room.createdAt,
    createdByNickname: room.createdByNickname,
    createdByUserId: room.createdByUserId ?? null,
    occupantCount: room.occupantCount,
    coverUrl: room.coverUrl ?? null,
    interestSlugs: Array.isArray(room.interestSlugs)
      ? [...room.interestSlugs]
      : [],
  };
}
