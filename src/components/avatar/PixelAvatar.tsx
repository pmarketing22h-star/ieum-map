"use client";

import {
  hairFill,
  outfitFill,
  skinFill,
} from "@/lib/avatar/palette";
import type { PixelAvatarConfig } from "@/lib/avatar/types";
import { DEFAULT_PIXEL_AVATAR } from "@/lib/avatar/types";

export type PixelAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_PX: Record<PixelAvatarSize, number> = {
  xs: 24,
  sm: 40,
  md: 64,
  lg: 96,
  xl: 128,
};

interface PixelAvatarProps {
  config?: PixelAvatarConfig | null;
  size?: PixelAvatarSize;
  className?: string;
  title?: string;
}

/**
 * Reusable original pixel avatar (SVG layers).
 * Safe for profile / chat / MY / CLUB later — no external assets.
 */
export function PixelAvatar({
  config,
  size = "md",
  className = "",
  title = "픽셀 아바타",
}: PixelAvatarProps) {
  const c = config ?? DEFAULT_PIXEL_AVATAR;
  const px = SIZE_PX[size];
  const skin = skinFill(c);
  const hair = hairFill(c);
  const outfit = outfitFill(c);
  const showHair = c.hairStyle !== "bald";

  return (
    <svg
      className={`pixel-avatar pixel-avatar--${size}${className ? ` ${className}` : ""}`}
      width={px}
      height={px}
      viewBox="0 0 32 32"
      role="img"
      aria-label={title}
      shapeRendering="crispEdges"
    >
      <title>{title}</title>
      {/* soft ground shadow */}
      <ellipse cx="16" cy="30" rx="8" ry="1.5" fill="rgba(90,52,32,0.18)" />

      {/* body / outfit */}
      {c.outfit === "dress" ? (
        <path d="M10 18 L22 18 L24 28 L8 28 Z" fill={outfit} />
      ) : c.outfit === "overalls" ? (
        <>
          <rect x="11" y="18" width="10" height="10" fill={outfit} />
          <rect x="13" y="16" width="2" height="3" fill={outfit} />
          <rect x="17" y="16" width="2" height="3" fill={outfit} />
          <rect x="12" y="20" width="8" height="3" fill="#f3e6c8" opacity="0.35" />
        </>
      ) : c.outfit === "hoodie" ? (
        <>
          <rect x="10" y="17" width="12" height="11" fill={outfit} />
          <path d="M10 18 Q16 14 22 18" fill={outfit} />
        </>
      ) : (
        <rect x="11" y="18" width="10" height="10" fill={outfit} />
      )}

      {/* neck */}
      <rect x="14" y="16" width="4" height="3" fill={skin} />

      {/* head */}
      <rect x="10" y="6" width="12" height="12" fill={skin} />

      {/* hair */}
      {showHair && c.hairStyle === "short" ? (
        <path d="M10 6 h12 v3 H10 Z M10 6 v4 h2 V6 Z M20 6 v4 h2 V6 Z" fill={hair} />
      ) : null}
      {showHair && c.hairStyle === "bob" ? (
        <path
          d="M9 7 h14 v6 H9 Z M10 6 h12 v2 H10 Z M9 12 v5 h2 v-5 Z M21 12 v5 h2 v-5 Z"
          fill={hair}
        />
      ) : null}
      {showHair && c.hairStyle === "long" ? (
        <path
          d="M10 5 h12 v3 H10 Z M9 8 h2 v14 H9 Z M21 8 h2 v14 h-2 Z M10 6 h12 v4 H10 Z"
          fill={hair}
        />
      ) : null}
      {showHair && c.hairStyle === "spiky" ? (
        <path
          d="M10 8 L12 3 L14 8 L16 2 L18 8 L20 3 L22 8 L22 10 L10 10 Z"
          fill={hair}
        />
      ) : null}
      {showHair && c.hairStyle === "bun" ? (
        <>
          <rect x="10" y="7" width="12" height="3" fill={hair} />
          <rect x="13" y="3" width="6" height="5" fill={hair} />
        </>
      ) : null}

      {/* eyes */}
      <rect x="13" y="11" width="2" height="2" fill="#243447" />
      <rect x="17" y="11" width="2" height="2" fill="#243447" />
      {/* smile */}
      <rect x="14" y="14" width="4" height="1" fill="#8a4a32" opacity="0.7" />

      {/* accessories */}
      {c.accessory === "glasses" ? (
        <>
          <rect
            x="12"
            y="10"
            width="4"
            height="3"
            fill="none"
            stroke="#243447"
            strokeWidth="1"
          />
          <rect
            x="16"
            y="10"
            width="4"
            height="3"
            fill="none"
            stroke="#243447"
            strokeWidth="1"
          />
          <rect x="15" y="11" width="2" height="1" fill="#243447" />
        </>
      ) : null}
      {c.accessory === "hat" ? (
        <>
          <rect x="9" y="5" width="14" height="2" fill="#5a3420" />
          <rect x="11" y="2" width="10" height="4" fill="#7a4a28" />
        </>
      ) : null}
      {c.accessory === "scarf" ? (
        <path d="M12 17 h8 v2 H18 v4 h-2 v-4 H12 Z" fill="#e86a55" />
      ) : null}
      {c.accessory === "flower" ? (
        <>
          <rect x="20" y="7" width="2" height="2" fill="#e88aad" />
          <rect x="22" y="7" width="2" height="2" fill="#f0b429" />
          <rect x="20" y="9" width="2" height="2" fill="#f0b429" />
          <rect x="22" y="9" width="2" height="2" fill="#e88aad" />
        </>
      ) : null}
    </svg>
  );
}
