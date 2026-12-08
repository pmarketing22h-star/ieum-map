/**
 * Shared pixel-avatar SVG markup — same layers as MY ROOM / PixelAvatar.
 * Used by React (PixelAvatar) and Phaser (data-URL textures).
 */

import {
  hairFill,
  outfitFill,
  skinFill,
} from "@/lib/avatar/palette";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { DEFAULT_PIXEL_AVATAR } from "@/lib/avatar/types";

/** Inner SVG shapes (viewBox 0 0 32 32), no root element. */
export function pixelAvatarInnerMarkup(
  config: PixelAvatarConfig | null | undefined,
): string {
  const c = config ?? DEFAULT_PIXEL_AVATAR;
  const skin = skinFill(c);
  const hair = hairFill(c);
  const outfit = outfitFill(c);
  const showHair = c.hairStyle !== "bald";

  const parts: string[] = [];

  parts.push(
    `<ellipse cx="16" cy="30" rx="8" ry="1.5" fill="rgba(90,52,32,0.18)"/>`,
  );

  if (c.outfit === "dress") {
    parts.push(`<path d="M10 18 L22 18 L24 28 L8 28 Z" fill="${outfit}"/>`);
  } else if (c.outfit === "overalls") {
    parts.push(`<rect x="11" y="18" width="10" height="10" fill="${outfit}"/>`);
    parts.push(`<rect x="13" y="16" width="2" height="3" fill="${outfit}"/>`);
    parts.push(`<rect x="17" y="16" width="2" height="3" fill="${outfit}"/>`);
    parts.push(
      `<rect x="12" y="20" width="8" height="3" fill="#f3e6c8" opacity="0.35"/>`,
    );
  } else if (c.outfit === "hoodie") {
    parts.push(`<rect x="10" y="17" width="12" height="11" fill="${outfit}"/>`);
    parts.push(`<path d="M10 18 Q16 14 22 18" fill="${outfit}"/>`);
  } else {
    parts.push(`<rect x="11" y="18" width="10" height="10" fill="${outfit}"/>`);
  }

  parts.push(`<rect x="14" y="16" width="4" height="3" fill="${skin}"/>`);
  parts.push(`<rect x="10" y="6" width="12" height="12" fill="${skin}"/>`);

  if (showHair && c.hairStyle === "short") {
    parts.push(
      `<path d="M10 6 h12 v3 H10 Z M10 6 v4 h2 V6 Z M20 6 v4 h2 V6 Z" fill="${hair}"/>`,
    );
  } else if (showHair && c.hairStyle === "bob") {
    parts.push(
      `<path d="M9 7 h14 v6 H9 Z M10 6 h12 v2 H10 Z M9 12 v5 h2 v-5 Z M21 12 v5 h2 v-5 Z" fill="${hair}"/>`,
    );
  } else if (showHair && c.hairStyle === "long") {
    parts.push(
      `<path d="M10 5 h12 v3 H10 Z M9 8 h2 v14 H9 Z M21 8 h2 v14 h-2 Z M10 6 h12 v4 H10 Z" fill="${hair}"/>`,
    );
  } else if (showHair && c.hairStyle === "spiky") {
    parts.push(
      `<path d="M10 8 L12 3 L14 8 L16 2 L18 8 L20 3 L22 8 L22 10 L10 10 Z" fill="${hair}"/>`,
    );
  } else if (showHair && c.hairStyle === "bun") {
    parts.push(`<rect x="10" y="7" width="12" height="3" fill="${hair}"/>`);
    parts.push(`<rect x="13" y="3" width="6" height="5" fill="${hair}"/>`);
  }

  parts.push(`<rect x="13" y="11" width="2" height="2" fill="#243447"/>`);
  parts.push(`<rect x="17" y="11" width="2" height="2" fill="#243447"/>`);
  parts.push(
    `<rect x="14" y="14" width="4" height="1" fill="#8a4a32" opacity="0.7"/>`,
  );

  if (c.accessory === "glasses") {
    parts.push(
      `<rect x="12" y="10" width="4" height="3" fill="none" stroke="#243447" stroke-width="1"/>`,
    );
    parts.push(
      `<rect x="16" y="10" width="4" height="3" fill="none" stroke="#243447" stroke-width="1"/>`,
    );
    parts.push(`<rect x="15" y="11" width="2" height="1" fill="#243447"/>`);
  } else if (c.accessory === "hat") {
    parts.push(`<rect x="9" y="5" width="14" height="2" fill="#5a3420"/>`);
    parts.push(`<rect x="11" y="2" width="10" height="4" fill="#7a4a28"/>`);
  } else if (c.accessory === "scarf") {
    parts.push(
      `<path d="M12 17 h8 v2 H18 v4 h-2 v-4 H12 Z" fill="#e86a55"/>`,
    );
  } else if (c.accessory === "flower") {
    parts.push(`<rect x="20" y="7" width="2" height="2" fill="#e88aad"/>`);
    parts.push(`<rect x="22" y="7" width="2" height="2" fill="#f0b429"/>`);
    parts.push(`<rect x="20" y="9" width="2" height="2" fill="#f0b429"/>`);
    parts.push(`<rect x="22" y="9" width="2" height="2" fill="#e88aad"/>`);
  }

  return parts.join("");
}

/** Full SVG document string for Phaser / data-URL textures. */
export function pixelAvatarSvgDocument(
  config: PixelAvatarConfig | null | undefined,
  size = 32,
): string {
  const inner = pixelAvatarInnerMarkup(config);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" shape-rendering="crispEdges">${inner}</svg>`;
}

/** Stable Phaser texture key from the 6 avatar keys. */
export function pixelAvatarTextureKey(config: PixelAvatarConfig): string {
  return `pxav-${config.skin}-${config.hairStyle}-${config.hairColor}-${config.outfit}-${config.outfitColor}-${config.accessory}`;
}
