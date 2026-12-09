import type {
  CreateRoomInput,
  CreateRoomResult,
  DeleteRoomResult,
  Room,
  RoomRepository,
} from "./types";

/**
 * Prefer primary (Supabase); on failure fall back to secondary
 * (local file, or in-memory samples on Vercel) so the map keeps loading.
 */
export class HybridRoomRepository implements RoomRepository {
  constructor(
    private readonly primary: RoomRepository,
    private readonly secondary: RoomRepository,
  ) {}

  async listRooms(): Promise<Room[]> {
    try {
      return await this.primary.listRooms();
    } catch (error) {
      console.error("Primary room list failed; using fallback", error);
      try {
        return await this.secondary.listRooms();
      } catch (fallbackError) {
        console.error(
          "Fallback room list failed; returning empty list",
          fallbackError,
        );
        return [];
      }
    }
  }

  async getRoom(id: string): Promise<Room | null> {
    try {
      const room = await this.primary.getRoom(id);
      if (room) return room;
    } catch (error) {
      console.error("Primary getRoom failed; trying fallback", error);
    }
    try {
      return await this.secondary.getRoom(id);
    } catch (fallbackError) {
      console.error("Fallback getRoom failed", fallbackError);
      return null;
    }
  }

  async createRoom(input: CreateRoomInput): Promise<CreateRoomResult> {
    try {
      return await this.primary.createRoom(input);
    } catch (error) {
      console.error("Primary createRoom failed; using fallback", error);
      try {
        return await this.secondary.createRoom(input);
      } catch (fallbackError) {
        // On Vercel, Memory secondary always refuses create — surface the
        // primary (Supabase) failure so Preview logs/API are diagnosable.
        console.error(
          "Fallback createRoom failed; rethrowing primary error",
          fallbackError,
        );
        throw error;
      }
    }
  }

  async deleteRoom(id: string, hostToken: string): Promise<DeleteRoomResult> {
    // Prefer primary. Never treat a secondary (file/memory) delete as success
    // when primary said not_found / forbidden — that clears hostToken while
    // the Supabase row (and map list) still exist.
    try {
      const result = await this.primary.deleteRoom(id, hostToken);
      if (result.ok) return result;
      // already gone on primary — do not invent success via secondary
      if (result.reason === "not_found") return result;
      // wrong/missing token — never fall back (spoof / false delete)
      if (result.reason === "forbidden" || result.reason === "no_host_token") {
        return result;
      }
      if (result.reason === "unavailable") {
        console.error(
          "Primary delete unavailable (need SUPABASE_SERVICE_ROLE_KEY); trying fallback",
        );
      }
    } catch (error) {
      console.error("Primary deleteRoom failed; trying fallback", error);
    }

    try {
      return await this.secondary.deleteRoom(id, hostToken);
    } catch (fallbackError) {
      console.error("Fallback deleteRoom failed", fallbackError);
      return { ok: false, reason: "unavailable" };
    }
  }
}
