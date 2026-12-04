"use client";

import { useEffect, useState } from "react";
import { hasHostToken } from "./host-token";

function readIsHost(roomId: string, assumeHost: boolean): boolean {
  // assumeHost: same-tab create just saved a token (before remount).
  // Authorization for DELETE still requires getHostToken(roomId).
  if (assumeHost) return true;
  if (typeof window === "undefined") return false;
  return hasHostToken(roomId);
}

/**
 * Whether this browser holds the host token for `roomId`.
 * Sync-reads localStorage on the client so soft-nav re-entry keeps 「방 삭제」.
 * Tokens are keyed per roomId — never shared across rooms.
 */
export function useIsRoomHost(roomId: string, assumeHost = false): boolean {
  const [isHost, setIsHost] = useState(() => readIsHost(roomId, assumeHost));

  useEffect(() => {
    setIsHost(readIsHost(roomId, assumeHost));
  }, [roomId, assumeHost]);

  return isHost;
}
