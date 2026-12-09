import { removeRoomFromMapSession } from "@/lib/map/view-session";
import {
  clearHostToken,
  hasHostToken,
  saveHostToken,
  setHostTokenOwner,
  type HostTokenOwner,
} from "./host-token";
import { HOST_DELETE_SCHEMA_HINT } from "./host-token-schema";
import type { CreateRoomInput, HostTokenOmitReason, Room } from "./types";
import { verifyRoomGone } from "./verify-room-gone";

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
  opts?: {
    accessToken?: string | null;
    /** Explicit host-token scope — required when Auth may still be hydrating. */
    hostOwner?: HostTokenOwner;
  },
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
    if (opts?.hostOwner) {
      setHostTokenOwner(opts.hostOwner);
      saveHostToken(result.room.id, result.hostToken, opts.hostOwner);
    } else {
      saveHostToken(result.room.id, result.hostToken);
    }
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

/**
 * Host delete. Clears hostToken only after API success (or idempotent 404)
 * and GET confirms the row is gone. On failure / still-exists / uncertain:
 * keep hostToken and throw (KO error). Tombstones the map session only when
 * confirmed gone so soft-nav cannot revive the pin from stale SSR.
 */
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
  // 404 = already gone (idempotent retry) — still confirm + clear token.
  if (!res.ok && res.status !== 404) {
    // Keep hostToken — caller shows KO error.
    throw new Error(data.error ?? "방 삭제에 실패했습니다.");
  }

  const verdict = await verifyRoomGone(roomId, { force: true });
  if (verdict === "exists") {
    throw new Error(
      "방 삭제에 실패했습니다. 맵에 방이 남아 있어요. 잠시 후 다시 시도해 주세요.",
    );
  }
  if (verdict === "uncertain") {
    // Do not drop host capability on a flaky confirm — host can retry.
    throw new Error(
      "방 삭제 확인에 실패했습니다. 방장 권한이 유지됩니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  // Confirmed gone — drop capability + map pin (tombstone blocks stale SSR).
  clearHostToken(roomId);
  removeRoomFromMapSession(roomId);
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
  type HostTokenOwner,
} from "./host-token";
