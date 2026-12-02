"use client";

import { useEffect, useRef } from "react";
import type Phaser from "phaser";
import type { GuestIdentity } from "@/lib/guest/identity";

interface PhaserHostProps {
  identity: GuestIdentity;
  stubCount: number;
}

export function PhaserHost({ identity, stubCount }: PhaserHostProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let destroyed = false;
    let game: Phaser.Game | null = null;

    async function boot() {
      if (!parentRef.current) return;
      const { createPixelRoomGame } = await import("@/lib/phaser/createGame");
      if (destroyed || !parentRef.current) return;
      parentRef.current.replaceChildren();
      game = createPixelRoomGame(parentRef.current, identity, stubCount);
    }

    void boot();

    return () => {
      destroyed = true;
      if (game) {
        game.destroy(true);
        game = null;
      }
    };
  }, [identity, stubCount]);

  return <div ref={parentRef} className="phaser-host" />;
}
