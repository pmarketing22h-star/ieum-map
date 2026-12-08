"use client";

import { useEffect, useState } from "react";
import { hasHostToken, subscribeHostTokenOwner } from "./host-token";

function readIsHost(roomId: string, assumeHost: boolean): boolean {
  // assumeHost: same-tab create just saved a token (before remount).
  // Authorization for DELETE still requires getHostToken(roomId).
  if (assumeHost) return true;
  if (typeof window === "undefined") return false;
  return hasHostToken(roomId);
}

/**
 * Whether this browser holds the host token for `roomId` under the active
 * host-token owner (member uid or guest). Re-reads on owner switch/logout.
 */
export function useIsRoomHost(roomId: string, assumeHost = false): boolean {
  const [isHost, setIsHost] = useState(() => readIsHost(roomId, assumeHost));

  useEffect(() => {
    setIsHost(readIsHost(roomId, assumeHost));
    return subscribeHostTokenOwner(() => {
      setIsHost(readIsHost(roomId, assumeHost));
    });
  }, [roomId, assumeHost]);

  return isHost;
}
