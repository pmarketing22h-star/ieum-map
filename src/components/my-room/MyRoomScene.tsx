"use client";

import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { ClubShelfButton } from "@/components/my-room/ClubShelfButton";
import { MyRoomFurniture } from "@/components/my-room/MyRoomFurniture";
import { TreasureChestButton } from "@/components/my-room/TreasureChestButton";
import type { PixelAvatarConfig } from "@/lib/avatar/types";

interface MyRoomSceneProps {
  avatar: PixelAvatarConfig | null;
  nickname: string;
  saveCount?: number;
  onOpenChest?: () => void;
  chestDisabled?: boolean;
  clubCount?: number;
  pendingClubCount?: number;
  onOpenClubs?: () => void;
  clubsDisabled?: boolean;
}

/** Cozy pixel room stage — furniture + avatar + chest + Phase 8.6 club shelf. */
export function MyRoomScene({
  avatar,
  nickname,
  saveCount = 0,
  onOpenChest,
  chestDisabled = false,
  clubCount = 0,
  pendingClubCount = 0,
  onOpenClubs,
  clubsDisabled = false,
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
        {onOpenClubs ? (
          <div className="my-room-scene__clubs">
            <ClubShelfButton
              clubCount={clubCount}
              pendingCount={pendingClubCount}
              onOpen={onOpenClubs}
              disabled={clubsDisabled}
            />
          </div>
        ) : null}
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
