import type {
  HairColor,
  OutfitColor,
  PixelAvatarConfig,
  SkinTone,
} from "./types";

/** Hex fills — cozy Stardew-adjacent, original palette. */
export const SKIN_HEX: Record<SkinTone, string> = {
  fair: "#f6d7c3",
  light: "#e8b996",
  medium: "#c8885a",
  tan: "#a0663a",
  deep: "#6b3d24",
};

export const HAIR_HEX: Record<HairColor, string> = {
  black: "#1c1a1a",
  brown: "#6b3f22",
  blonde: "#e6c35c",
  auburn: "#a04828",
  pink: "#e88aad",
  mint: "#6fcf9c",
};

export const OUTFIT_HEX: Record<OutfitColor, string> = {
  cream: "#f3e6c8",
  forest: "#2f6b45",
  coral: "#e86a55",
  sky: "#5aa9d6",
  ink: "#243447",
  sun: "#f0b429",
};

/** Map outfit color → nearest guest room AvatarId for Presence compat. */
export function guestAvatarIdFromConfig(
  config: PixelAvatarConfig,
): "mint" | "wave" | "foam" | "coral" | "ink" | "sun" {
  switch (config.outfitColor) {
    case "forest":
      return "mint";
    case "sky":
      return "wave";
    case "cream":
      return "foam";
    case "coral":
      return "coral";
    case "ink":
      return "ink";
    case "sun":
      return "sun";
    default:
      return "mint";
  }
}

export function skinFill(config: PixelAvatarConfig): string {
  return SKIN_HEX[config.skin];
}

export function hairFill(config: PixelAvatarConfig): string {
  return HAIR_HEX[config.hairColor];
}

export function outfitFill(config: PixelAvatarConfig): string {
  return OUTFIT_HEX[config.outfitColor];
}
