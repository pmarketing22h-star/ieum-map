import { clearHostToken, hasHostToken, saveHostToken } from "./host-token";
import { HOST_DELETE_SCHEMA_HINT } from "./host-token-schema";
import type { CreateRoomInput, HostTokenOmitReason, Room } from "./types";

export interface PostRoomResult {
  room: Room;
  /** True when plaintext host token was stored for this room on this device. */
  isHost: boolean;
  /**
   * True when the server created the room but omitted hostToken
   * (typically Preview DB missing migration 005). Delete button stays hidden.
   */
  hostDeleteSetupRequired: boolean;
  /** User-facing setup hint when hostDeleteSetupRequired. */
  hostDeleteSetupHint: string | null;
}

function isRetryableCreateStatus(status: number): boolean {
  // Only transient gateway/network failures. Do not retry 4xx or app 500/503
  // (validation / known setup errors) — avoids duplicate rooms on success+lost body.
  return status === 0 || status === 502 || status === 504;
}

async function postRoomOnce(
  input: CreateRoomInput,
  accessToken?: string | null,
): Promise<{
  ok: boolean;
  status: number;
  room?: Room;
  hostToken?: string;
  hostDeleteIssued?: boolean;
  hostDeleteReason?: HostTokenOmitReason;
  hostDeleteHint?: string;
  error?: string;
  retryable: boolean;
}> {
  let res: Response;
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    res = await fetch("/api/rooms", {
      method: "POST",
      headers,
      // Never send createdByUserId from the client — server verifies JWT.
      body: JSON.stringify({
        ...input,
        createdByUserId: undefined,
      }),
    });
  } catch {
    return { ok: false, status: 0, error: "네트워크 오류로 방을 만들지 못했습니다.", retryable: true };
  }

  const data = (await res.json().catch(() => ({}))) as {
    room?: Room;
    hostToken?: string;
    hostDelete?: {
      issued?: boolean;
      reason?: HostTokenOmitReason;
      hint?: string;
    };
    error?: string;
  };

  if (!res.ok || !data.room) {
    return {
      ok: false,
      status: res.status,
      error: data.error ?? "방 만들기에 실패했습니다.",
      retryable: isRetryableCreateStatus(res.status),
    };
  }

  return {
    ok: true,
    status: res.status,
    room: data.room,
    hostToken: data.hostToken,
    hostDeleteIssued: data.hostDelete?.issued,
    hostDeleteReason: data.hostDelete?.reason,
    hostDeleteHint: data.hostDelete?.hint,
    retryable: false,
  };
}

export async function fetchRooms(): Promise<Room[]> {
  const res = await fetch("/api/rooms", { cache: "no-store" });
  if (!res.ok) throw new Error("rooms fetch failed");
  const data = (await res.json()) as { rooms: Room[] };
  return data.rooms;
}

/**
 * Create a room. Retries once on transient 5xx/network so a cold Preview
 * function does not look like "first click fails, second works".
 * Does not retry 4xx (validation) to avoid duplicate user-visible errors.
 */
export async function postRoom(
  input: CreateRoomInput,
  opts?: { accessToken?: string | null },
): Promise<PostRoomResult> {
  const token = opts?.accessToken ?? null;
  let result = await postRoomOnce(input, token);
  if (!result.ok && result.retryable) {
    result = await postRoomOnce(input, token);
  }
  if (!result.ok || !result.room) {
    throw new Error(result.error ?? "방 만들기에 실패했습니다.");
  }

  if (typeof result.hostToken === "string" && result.hostToken) {
    saveHostToken(result.room.id, result.hostToken);
  } else if (typeof window !== "undefined") {
    console.warn(
      "[ieum-rooms] create response missing hostToken; room delete UI will stay hidden",
      result.room.id,
      result.hostDeleteReason ?? "unknown",
    );
  }

  const isHost = hasHostToken(result.room.id);
  // Prefer explicit server flag; fall back when older deploy omitted hostDelete.
  const hostDeleteSetupRequired =
    !isHost &&
    (result.hostDeleteIssued === false ||
      !result.hostToken ||
      result.hostDeleteReason === "missing_host_token_hash_column");

  return {
    room: result.room,
    isHost,
    hostDeleteSetupRequired,
    hostDeleteSetupHint: hostDeleteSetupRequired
      ? result.hostDeleteHint?.trim() || HOST_DELETE_SCHEMA_HINT
      : null,
  };
}

export async function deleteRoomRequest(
  roomId: string,
  hostToken: string,
): Promise<void> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      "x-host-token": hostToken,
    },
    body: JSON.stringify({ hostToken }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? "방 삭제에 실패했습니다.");
  }
  clearHostToken(roomId);
}

export async function fetchRoom(roomId: string): Promise<Room | null> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("room fetch failed");
  const data = (await res.json()) as { room?: Room };
  return data.room ?? null;
}

export { getOrCreateNickname as getGuestNickname } from "@/lib/guest/identity";
export {
  clearHostToken,
  getHostToken,
  getHostTokenOwner,
  hasHostToken,
  hasHostRoomHint,
  listHostRoomHints,
  saveHostToken,
  setHostTokenOwner,
  subscribeHostTokenOwner,
} from "./host-token";
