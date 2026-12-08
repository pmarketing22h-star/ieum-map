"use client";

import { useEffect, useState } from "react";
import { fetchPublicProfilesByIds } from "@/lib/auth/public-profiles";
import type { Room } from "@/lib/rooms/types";

interface CreatorBylineProps {
  room: Room;
  className?: string;
}

/**
 * Creator display: prefer live profiles_public nick via createdByUserId;
 * fall back to frozen createdByNickname. Room title stays separate.
 */
export function CreatorByline({ room, className }: CreatorBylineProps) {
  const fallback = room.createdByNickname;
  const [label, setLabel] = useState(fallback);

  useEffect(() => {
    setLabel(room.createdByNickname);
    const uid = room.createdByUserId?.trim();
    if (!uid) return;
    let cancelled = false;
    void (async () => {
      const map = await fetchPublicProfilesByIds([uid]);
      const live = map.get(uid)?.nickname?.trim();
      if (!cancelled && live) setLabel(live);
    })();
    return () => {
      cancelled = true;
    };
  }, [room.id, room.createdByUserId, room.createdByNickname]);

  return (
    <span className={className}>
      by <strong>{label}</strong>
    </span>
  );
}
