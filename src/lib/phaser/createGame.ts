import * as Phaser from "phaser";
import type { GuestIdentity } from "@/lib/guest/identity";
import type { LocalPose, RoomSyncChannel } from "@/lib/realtime/types";
import { notePixelRoomGameCreate } from "./lifecycle-stats";
import { PixelRoomScene, ROOM_HEIGHT, ROOM_WIDTH } from "./PixelRoomScene";

export function createPixelRoomGame(
  parent: HTMLElement,
  identity: GuestIdentity,
  channel: RoomSyncChannel,
  spawn: LocalPose,
  onOccupancy?: (count: number) => void,
): Phaser.Game {
  const createN = notePixelRoomGameCreate();
  if (process.env.NODE_ENV !== "production") {
    console.info(`[ieum-phaser] Game create #${createN}`);
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: ROOM_WIDTH,
    height: ROOM_HEIGHT,
    backgroundColor: "#b9ddd4",
    pixelArt: true,
    antialias: false,
    physics: {
      default: "arcade",
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [],
  });

  game.events.once(Phaser.Core.Events.READY, () => {
    game.scene.add("PixelRoomScene", PixelRoomScene, true, {
      identity,
      channel,
      spawn,
      onOccupancy,
    });
  });

  // Phase 10.3 QA bridge — read-only pose for Playwright (no secrets).
  Object.defineProperty(parent, "__ieumPhaserGame", {
    value: game,
    configurable: true,
  });

  return game;
}
