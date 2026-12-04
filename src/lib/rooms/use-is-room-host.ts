"use client";

import { useEffect, useState } from "react";
import { hasHostToken } from "./host-token";

/**
 * Whether this browser holds the host token for `roomId`.
 * Always starts from `assumeHost` and re-reads localStorage after mount /
 * when roomId changes so SSR hydration and reused preview instances cannot
 * freeze a stale false. `assumeHost` covers same-tab create → preview.
 */
export function useIsRoomHost(roomId: string, assumeHost = false): boolean {
  const [isHost, setIsHost] = useState(assumeHost);

  useEffect(() => {
    setIsHost(assumeHost || hasHostToken(roomId));
  }, [roomId, assumeHost]);

  return isHost;
}
