"use client";

import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { MyRoomFurniture } from "@/components/my-room/MyRoomFurniture";
import { TreasureChestButton } from "@/components/my-room/TreasureChestButton";
import type { PixelAvatarConfig } from "@/lib/avatar/types";

interface MyRoomSceneProps {
  avatar: PixelAvatarConfig | null;
  nickname: string;
  saveCount?: number;
  onOpenChest?: () => void;
  chestDisabled?: boolean;
}

/** Cozy pixel room stage — furniture + avatar + Phase 7.4 treasure chest. */
export function MyRoomScene({
  avatar,
  nickname,
  saveCount = 0,
  onOpenChest,
  chestDisabled = false,
}: MyRoomSceneProps) {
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
        {onOpenChest ? (
          <div className="my-room-scene__chest">
            <TreasureChestButton
              saveCount={saveCount}
              onOpen={onOpenChest}
              disabled={chestDisabled}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
