import type Phaser from "phaser";
import { AVATAR_OPTIONS, type AvatarId } from "@/lib/guest/identity";

/** Draw cozy pixel furniture/floor as generated textures (no external assets). */
export function registerRoomTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });

  // Floor tile 32x32
  g.clear();
  g.fillStyle(0xd7efe8, 1);
  g.fillRect(0, 0, 32, 32);
  g.fillStyle(0xc5e6dc, 1);
  g.fillRect(0, 0, 32, 2);
  g.fillRect(0, 0, 2, 32);
  g.fillStyle(0xeaf7f3, 1);
  g.fillRect(2, 2, 12, 12);
  g.generateTexture("floor", 32, 32);

  // Wall strip
  g.clear();
  g.fillStyle(0xf4fafc, 1);
  g.fillRect(0, 0, 32, 48);
  g.fillStyle(0xd5ebf2, 1);
  g.fillRect(0, 44, 32, 4);
  g.fillStyle(0x1494c2, 1);
  g.fillRect(0, 10, 32, 3);
  g.generateTexture("wall", 32, 48);

  // Window
  g.clear();
  g.fillStyle(0x102532, 1);
  g.fillRect(0, 0, 48, 40);
  g.fillStyle(0x7ed7f0, 1);
  g.fillRect(4, 4, 18, 14);
  g.fillRect(26, 4, 18, 14);
  g.fillRect(4, 22, 18, 14);
  g.fillRect(26, 22, 18, 14);
  g.fillStyle(0x1fbf9a, 1);
  g.fillRect(4, 16, 40, 3);
  g.fillRect(22, 4, 4, 32);
  g.generateTexture("window", 48, 40);

  // Rug
  g.clear();
  g.fillStyle(0x1494c2, 1);
  g.fillRect(0, 0, 96, 56);
  g.fillStyle(0x1fbf9a, 1);
  g.fillRect(8, 8, 80, 40);
  g.fillStyle(0xf4fafc, 1);
  for (let i = 0; i < 5; i += 1) {
    g.fillRect(16 + i * 14, 18, 8, 8);
  }
  g.generateTexture("rug", 96, 56);

  // Sofa
  g.clear();
  g.fillStyle(0x3d5866, 1);
  g.fillRect(0, 10, 80, 28);
  g.fillStyle(0x102532, 1);
  g.fillRect(0, 0, 14, 38);
  g.fillRect(66, 0, 14, 38);
  g.fillStyle(0x1fbf9a, 1);
  g.fillRect(16, 14, 48, 16);
  g.generateTexture("sofa", 80, 38);

  // Plant
  g.clear();
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(8, 22, 12, 10);
  g.fillStyle(0x1fbf9a, 1);
  g.fillRect(6, 8, 16, 16);
  g.fillStyle(0x1494c2, 1);
  g.fillRect(10, 2, 8, 10);
  g.generateTexture("plant", 28, 32);

  // Table
  g.clear();
  g.fillStyle(0xc48a4a, 1);
  g.fillRect(0, 8, 48, 20);
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(4, 28, 6, 10);
  g.fillRect(38, 28, 6, 10);
  g.generateTexture("table", 48, 38);

  AVATAR_OPTIONS.forEach((option) => {
    drawAvatar(g, option.id, option.color);
    g.generateTexture(`avatar-${option.id}`, 16, 24);
  });

  g.destroy();
}

function drawAvatar(
  g: Phaser.GameObjects.Graphics,
  _id: AvatarId,
  color: number,
): void {
  g.clear();
  // shadow
  g.fillStyle(0x000000, 0.15);
  g.fillRect(2, 21, 12, 3);
  // legs
  g.fillStyle(0x102532, 1);
  g.fillRect(4, 18, 3, 5);
  g.fillRect(9, 18, 3, 5);
  // body
  g.fillStyle(color, 1);
  g.fillRect(3, 9, 10, 10);
  // head
  g.fillStyle(0xffe0c8, 1);
  g.fillRect(4, 2, 8, 8);
  // eyes
  g.fillStyle(0x102532, 1);
  g.fillRect(5, 5, 2, 2);
  g.fillRect(9, 5, 2, 2);
  // hair accent
  g.fillStyle(color, 1);
  g.fillRect(4, 1, 8, 2);
}
