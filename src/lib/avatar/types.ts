/**
 * Original free pixel avatar — layered SVG combo stored as JSON.
 * No paid APIs / no copyrighted game sprites.
 */

export const SKIN_TONES = ["fair", "light", "medium", "tan", "deep"] as const;
export const HAIR_STYLES = [
  "short",
  "bob",
  "long",
  "spiky",
  "bun",
  "bald",
] as const;
export const HAIR_COLORS = [
  "black",
  "brown",
  "blonde",
  "auburn",
  "pink",
  "mint",
] as const;
export const OUTFITS = ["tee", "hoodie", "overalls", "dress"] as const;
export const OUTFIT_COLORS = [
  "cream",
  "forest",
  "coral",
  "sky",
  "ink",
  "sun",
] as const;
export const ACCESSORIES = [
  "none",
  "glasses",
  "hat",
  "scarf",
  "flower",
] as const;

export type SkinTone = (typeof SKIN_TONES)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type HairColor = (typeof HAIR_COLORS)[number];
export type Outfit = (typeof OUTFITS)[number];
export type OutfitColor = (typeof OUTFIT_COLORS)[number];
export type Accessory = (typeof ACCESSORIES)[number];

export interface PixelAvatarConfig {
  skin: SkinTone;
  hairStyle: HairStyle;
  hairColor: HairColor;
  outfit: Outfit;
  outfitColor: OutfitColor;
  accessory: Accessory;
}

export const DEFAULT_PIXEL_AVATAR: PixelAvatarConfig = {
  skin: "medium",
  hairStyle: "short",
  hairColor: "brown",
  outfit: "tee",
  outfitColor: "forest",
  accessory: "none",
};
