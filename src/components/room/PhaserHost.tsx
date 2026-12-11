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

/**
 * Phase 8.6.1 — boot Phaser Game once per room session.
 * Peer join/move/chat must NOT destroy/recreate the Game (black flash).
 * Identity/channel/spawn are captured at boot; Scene owns peer sprite updates.
 */
export function PhaserHost({
  identity,
  channel,
  spawn,
  onOccupancy,
}: PhaserHostProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const occupancyRef = useRef(onOccupancy);
  occupancyRef.current = onOccupancy;

  // Boot-time snapshots — avoid remount when parent re-renders with new object refs.
  const identityRef = useRef(identity);
  const channelRef = useRef(channel);
  const spawnRef = useRef(spawn);
  // Keep refs current for the rare late-async boot race only.
  identityRef.current = identity;
  channelRef.current = channel;
  spawnRef.current = spawn;

  // Remount only when the local session changes (leave/re-enter), not on peer traffic.
  const sessionKey = identity.sessionId;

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
        identityRef.current,
        channelRef.current,
        spawnRef.current,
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
  }, [sessionKey]);

  return (
    <div
      ref={parentRef}
      className="phaser-host"
      // Phase 10.3 — reduce 300ms tap delay; touch walk handled in Scene.
      style={{ touchAction: "manipulation" }}
    />
  );
}
