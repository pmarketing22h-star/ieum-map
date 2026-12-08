"use client";

import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { MyRoomFurniture } from "@/components/my-room/MyRoomFurniture";
import type { PixelAvatarConfig } from "@/lib/avatar/types";

interface MyRoomSceneProps {
  avatar: PixelAvatarConfig | null;
  nickname: string;
}

/** Cozy pixel room stage — furniture + member avatar. Phase 7 can add shop layers. */
export function MyRoomScene({ avatar, nickname }: MyRoomSceneProps) {
  return (
    <div className="my-room-scene" aria-label={`${nickname}의 픽셀 방`}>
      <div className="my-room-scene__art">
        <MyRoomFurniture />
        <div className="my-room-scene__avatar">
          {avatar ? (
            <PixelAvatar config={avatar} size="lg" title={nickname} />
          ) : (
            <span className="my-room-scene__avatar-fallback" aria-hidden>
              ▣
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
