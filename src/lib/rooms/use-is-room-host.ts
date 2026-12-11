"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/use-auth";
import {
  hasHostToken,
  setHostTokenOwner,
  subscribeHostTokenOwner,
} from "./host-token";

function readIsHost(roomId: string, assumeHost: boolean): boolean {
  // assumeHost: same-tab create just saved a token (before remount).
  // Authorization for DELETE still requires getHostToken(roomId).
  if (assumeHost) return true;
  if (typeof window === "undefined") return false;
  return hasHostToken(roomId);
}

/**
 * Whether this browser holds the host token for `roomId` under the active
 * host-token owner (member uid or guest). Re-reads on owner switch/logout
 * and when Auth hydrates (ready/userId) so refresh keeps 「방 삭제」.
 */
export function useIsRoomHost(roomId: string, assumeHost = false): boolean {
  const { ready, userId } = useAuth();
  const [isHost, setIsHost] = useState(() => readIsHost(roomId, assumeHost));

  useEffect(() => {
    // Align host-token scope with Auth before reading — covers refresh where
    // AuthProvider and this hook race on first paint (guest default → member).
    if (ready) {
      setHostTokenOwner(
        userId ? { kind: "member", userId } : { kind: "guest" },
      );
    }
    setIsHost(readIsHost(roomId, assumeHost));
    return subscribeHostTokenOwner(() => {
      setIsHost(readIsHost(roomId, assumeHost));
    });
  }, [roomId, assumeHost, ready, userId]);

  return isHost;
}
