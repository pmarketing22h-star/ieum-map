import {
  ACCESSORIES,
  DEFAULT_PIXEL_AVATAR,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  OUTFITS,
  SKIN_TONES,
  type PixelAvatarConfig,
} from "./types";

function pick<T extends readonly string[]>(list: T): T[number] {
  return list[Math.floor(Math.random() * list.length)]!;
}

export function randomPixelAvatar(): PixelAvatarConfig {
  return {
    skin: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES),
    hairColor: pick(HAIR_COLORS),
    outfit: pick(OUTFITS),
    outfitColor: pick(OUTFIT_COLORS),
    accessory: pick(ACCESSORIES),
  };
}

export function isPixelAvatarConfig(value: unknown): value is PixelAvatarConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.skin === "string" &&
    (SKIN_TONES as readonly string[]).includes(v.skin) &&
    typeof v.hairStyle === "string" &&
    (HAIR_STYLES as readonly string[]).includes(v.hairStyle) &&
    typeof v.hairColor === "string" &&
    (HAIR_COLORS as readonly string[]).includes(v.hairColor) &&
    typeof v.outfit === "string" &&
    (OUTFITS as readonly string[]).includes(v.outfit) &&
    typeof v.outfitColor === "string" &&
    (OUTFIT_COLORS as readonly string[]).includes(v.outfitColor) &&
    typeof v.accessory === "string" &&
    (ACCESSORIES as readonly string[]).includes(v.accessory)
  );
}

export function normalizePixelAvatar(raw: unknown): PixelAvatarConfig {
  if (isPixelAvatarConfig(raw)) return { ...raw };
  return { ...DEFAULT_PIXEL_AVATAR };
}
