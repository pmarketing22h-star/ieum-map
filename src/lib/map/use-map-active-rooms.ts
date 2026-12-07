"use client";

import { useEffect, useState } from "react";
import {
  subscribeMapActiveRooms,
  type MapActiveCounts,
} from "@/lib/realtime/map-active-channel";

export interface MapActiveRoomsState {
  /** roomId → unique real occupants (≥1 only). Never mock. */
  counts: MapActiveCounts;
  /** True when hub subscription is live — legend may show “활성 채팅방”. */
  featureLive: boolean;
}

/**
 * Map viewers subscribe to real presence. Failures degrade to empty counts
 * without throwing (MapLibre must stay up).
 */
export function useMapActiveRooms(): MapActiveRoomsState {
  const [counts, setCounts] = useState<MapActiveCounts>({});
  const [featureLive, setFeatureLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let sub: { disconnect: () => void } | null = null;
    try {
      sub = subscribeMapActiveRooms(
        (next) => {
          if (!cancelled) setCounts(next);
        },
        (ready) => {
          if (!cancelled) setFeatureLive(ready);
        },
      );
    } catch (error) {
      console.warn("[ieum-map-active] hook failed", error);
    }
    return () => {
      cancelled = true;
      try {
        sub?.disconnect();
      } catch {
        // ignore
      }
    };
  }, []);

  return { counts, featureLive };
}
