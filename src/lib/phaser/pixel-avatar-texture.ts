import type * as Phaser from "phaser";
import {
  pixelAvatarSvgDocument,
  pixelAvatarTextureKey,
} from "@/lib/avatar/render-svg";
import type { PixelAvatarConfig } from "@/lib/avatar/types";

/**
 * Ensure a Phaser texture exists for a full pixel avatar (MY ROOM SVG).
 * Returns the texture key when ready; may be async on first load.
 */
export function ensurePixelAvatarTexture(
  scene: Phaser.Scene,
  config: PixelAvatarConfig,
): Promise<string> {
  const key = pixelAvatarTextureKey(config);
  if (scene.textures.exists(key)) return Promise.resolve(key);

  const svg = pixelAvatarSvgDocument(config, 32);
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  return new Promise((resolve, reject) => {
    if (scene.textures.exists(key)) {
      resolve(key);
      return;
    }
    const img = new Image();
    img.decoding = "sync";
    img.onload = () => {
      try {
        if (!scene.sys || !scene.textures) {
          reject(new Error("scene destroyed"));
          return;
        }
        if (!scene.textures.exists(key)) {
          scene.textures.addImage(key, img);
        }
        resolve(key);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error(`pixel avatar texture failed: ${key}`));
    img.src = dataUrl;
  });
}

export function guestPaletteTextureKey(avatarId: string): string {
  return `avatar-${avatarId}`;
}
