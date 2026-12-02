import * as Phaser from "phaser";
import type { GuestIdentity } from "@/lib/guest/identity";
import { PixelRoomScene, ROOM_HEIGHT, ROOM_WIDTH } from "./PixelRoomScene";

export function createPixelRoomGame(
  parent: HTMLElement,
  identity: GuestIdentity,
  stubCount: number,
): Phaser.Game {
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
    // Do not auto-boot the scene without payload — add it on READY.
    scene: [],
  });

  game.events.once(Phaser.Core.Events.READY, () => {
    game.scene.add("PixelRoomScene", PixelRoomScene, true, {
      identity,
      stubCount,
    });
  });

  return game;
}
