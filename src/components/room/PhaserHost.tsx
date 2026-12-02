"use client";

import { useEffect, useRef } from "react";
import type Phaser from "phaser";
import type { GuestIdentity } from "@/lib/guest/identity";
import type { LocalPose, RoomSyncChannel } from "@/lib/realtime/types";

interface PhaserHostProps {
  identity: GuestIdentity;
  channel: RoomSyncChannel;
  spawn: LocalPose;
  onOccupancy: (count: number) => void;
}

export function PhaserHost({
  identity,
  channel,
  spawn,
  onOccupancy,
}: PhaserHostProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const occupancyRef = useRef(onOccupancy);
  occupancyRef.current = onOccupancy;

  useEffect(() => {
    let destroyed = false;
    let game: Phaser.Game | null = null;

    async function boot() {
      if (!parentRef.current) return;
      const { createPixelRoomGame } = await import("@/lib/phaser/createGame");
      if (destroyed || !parentRef.current) return;
      parentRef.current.replaceChildren();
      game = createPixelRoomGame(
        parentRef.current,
        identity,
        channel,
        spawn,
        (count) => occupancyRef.current(count),
      );
    }

    void boot();

    return () => {
      destroyed = true;
      if (game) {
        game.destroy(true);
        game = null;
      }
    };
  }, [identity, channel, spawn]);

  return <div ref={parentRef} className="phaser-host" />;
}
