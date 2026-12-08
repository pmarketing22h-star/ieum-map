import type Phaser from "phaser";
import { AVATAR_OPTIONS, type AvatarId } from "@/lib/guest/identity";

/**
 * Phase 5.4.4 — cozy lounge textures (cream / wood / sage).
 * Generated Graphics only — no external assets. One default theme.
 */
export function registerRoomTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });

  // Wood floor tile 32x32
  g.clear();
  g.fillStyle(0xc9a574, 1);
  g.fillRect(0, 0, 32, 32);
  g.fillStyle(0xb8905c, 1);
  g.fillRect(0, 0, 32, 1);
  g.fillRect(0, 15, 32, 1);
  g.fillRect(0, 31, 32, 1);
  g.fillStyle(0xd4b48a, 1);
  g.fillRect(2, 3, 12, 4);
  g.fillRect(18, 18, 10, 4);
  g.generateTexture("floor", 32, 32);

  // Cream wall strip with wood baseboard
  g.clear();
  g.fillStyle(0xfff8ea, 1);
  g.fillRect(0, 0, 32, 48);
  g.fillStyle(0xf3ecda, 1);
  g.fillRect(0, 0, 32, 4);
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(0, 42, 32, 6);
  g.fillStyle(0x7a9e7e, 1);
  g.fillRect(0, 10, 32, 2);
  g.generateTexture("wall", 32, 48);

  // Soft window (cream frame + sky — no neon)
  g.clear();
  g.fillStyle(0x5a3420, 1);
  g.fillRect(0, 0, 56, 44);
  g.fillStyle(0xfff8ea, 1);
  g.fillRect(3, 3, 50, 38);
  g.fillStyle(0xb8d4e8, 1);
  g.fillRect(6, 6, 20, 14);
  g.fillRect(30, 6, 20, 14);
  g.fillRect(6, 24, 20, 14);
  g.fillRect(30, 24, 20, 14);
  g.fillStyle(0x7a9e7e, 1);
  g.fillRect(6, 18, 44, 3);
  g.fillRect(25, 6, 4, 32);
  g.fillStyle(0xe8f0c8, 0.55);
  g.fillRect(8, 28, 8, 6);
  g.generateTexture("window", 56, 44);

  // Sage/cream rug
  g.clear();
  g.fillStyle(0x4f7354, 1);
  g.fillRect(0, 0, 96, 56);
  g.fillStyle(0x7a9e7e, 1);
  g.fillRect(6, 6, 84, 44);
  g.fillStyle(0xfff8ea, 1);
  for (let i = 0; i < 4; i += 1) {
    g.fillRect(18 + i * 16, 20, 8, 8);
  }
  g.generateTexture("rug", 96, 56);

  // Warm sofa
  g.clear();
  g.fillStyle(0x6b4a32, 1);
  g.fillRect(0, 12, 84, 26);
  g.fillStyle(0x5a3420, 1);
  g.fillRect(0, 0, 14, 40);
  g.fillRect(70, 0, 14, 40);
  g.fillStyle(0x7a9e7e, 1);
  g.fillRect(16, 14, 52, 14);
  g.fillStyle(0xfff8ea, 1);
  g.fillRect(20, 16, 12, 8);
  g.fillRect(52, 16, 12, 8);
  g.generateTexture("sofa", 84, 40);

  // Plant — terracotta + sage
  g.clear();
  g.fillStyle(0xa05a32, 1);
  g.fillRect(8, 22, 12, 12);
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(7, 22, 14, 3);
  g.fillStyle(0x4f7354, 1);
  g.fillRect(6, 8, 16, 16);
  g.fillStyle(0x7a9e7e, 1);
  g.fillRect(10, 2, 8, 10);
  g.fillRect(4, 10, 6, 8);
  g.fillRect(18, 10, 6, 8);
  g.generateTexture("plant", 28, 34);

  // Wood table
  g.clear();
  g.fillStyle(0xc49a5c, 1);
  g.fillRect(0, 6, 52, 18);
  g.fillStyle(0xa07840, 1);
  g.fillRect(0, 22, 52, 4);
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(4, 26, 6, 12);
  g.fillRect(42, 26, 6, 12);
  g.generateTexture("table", 52, 38);

  // Chair
  g.clear();
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(4, 0, 4, 18);
  g.fillRect(16, 0, 4, 18);
  g.fillStyle(0xc49a5c, 1);
  g.fillRect(2, 14, 20, 8);
  g.fillStyle(0x7a9e7e, 1);
  g.fillRect(4, 16, 16, 4);
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(4, 22, 4, 10);
  g.fillRect(16, 22, 4, 10);
  g.generateTexture("chair", 24, 32);

  // Bookshelf
  g.clear();
  g.fillStyle(0x6b4226, 1);
  g.fillRect(0, 0, 40, 56);
  g.fillStyle(0x8b5a2b, 1);
  g.fillRect(2, 2, 36, 52);
  // shelves + book spines
  const spineColors = [0x4f7354, 0xc49a5c, 0x7a9e7e, 0xa05a32, 0x5a3420, 0xe8b84a];
  for (let row = 0; row < 3; row += 1) {
    const y = 6 + row * 16;
    g.fillStyle(0x5a3420, 1);
    g.fillRect(2, y + 12, 36, 2);
    for (let b = 0; b < 5; b += 1) {
      g.fillStyle(spineColors[(row * 5 + b) % spineColors.length]!, 1);
      g.fillRect(4 + b * 7, y, 6, 12);
    }
  }
  g.generateTexture("bookshelf", 40, 56);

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
  g.fillStyle(0x000000, 0.15);
  g.fillRect(2, 21, 12, 3);
  g.fillStyle(0x3d5c4a, 1);
  g.fillRect(4, 18, 3, 5);
  g.fillRect(9, 18, 3, 5);
  g.fillStyle(color, 1);
  g.fillRect(3, 9, 10, 10);
  g.fillStyle(0xffe0c8, 1);
  g.fillRect(4, 2, 8, 8);
  g.fillStyle(0x1e3a2f, 1);
  g.fillRect(5, 5, 2, 2);
  g.fillRect(9, 5, 2, 2);
  g.fillStyle(color, 1);
  g.fillRect(4, 1, 8, 2);
}
