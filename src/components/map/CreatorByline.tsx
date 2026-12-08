"use client";

import { useEffect, useState } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import {
  fetchPublicProfilesByIds,
  type PublicProfileView,
} from "@/lib/auth/public-profiles";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import type { Room } from "@/lib/rooms/types";

interface CreatorBylineProps {
  room: Room;
  className?: string;
}

/**
 * Creator display: prefer live profiles_public nick + avatar via createdByUserId;
 * fall back to frozen createdByNickname. Room title stays separate.
 */
export function CreatorByline({ room, className }: CreatorBylineProps) {
  const fallback = room.createdByNickname;
  const [label, setLabel] = useState(fallback);
  const [avatar, setAvatar] = useState<PixelAvatarConfig | null>(null);

  useEffect(() => {
    setLabel(room.createdByNickname);
    setAvatar(null);
    const uid = room.createdByUserId?.trim();
    if (!uid) return;
    let cancelled = false;
    void (async () => {
      const map = await fetchPublicProfilesByIds([uid], { force: true });
      const live: PublicProfileView | undefined = map.get(uid);
      if (cancelled || !live) return;
      if (live.nickname?.trim()) setLabel(live.nickname.trim());
      if (live.avatar) setAvatar(live.avatar);
    })();
    return () => {
      cancelled = true;
    };
  }, [room.id, room.createdByUserId, room.createdByNickname]);

  return (
    <span className={`creator-byline${className ? ` ${className}` : ""}`}>
      {avatar ? (
        <PixelAvatar
          config={avatar}
          size="xs"
          className="creator-byline__avatar"
          title={label}
        />
      ) : null}
      by <strong>{label}</strong>
    </span>
  );
}
