"use client";

import { pixelAvatarInnerMarkup } from "@/lib/avatar/render-svg";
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Reusable original pixel avatar (SVG layers).
 * Markup shared with Phaser room sprites via lib/avatar/render-svg.
 */
export function PixelAvatar({
  config,
  size = "md",
  className = "",
  title = "픽셀 아바타",
}: PixelAvatarProps) {
  const c = config ?? DEFAULT_PIXEL_AVATAR;
  const px = SIZE_PX[size];
  const html = `<title>${escapeXml(title)}</title>${pixelAvatarInnerMarkup(c)}`;

  return (
    <svg
      className={`pixel-avatar pixel-avatar--${size}${className ? ` ${className}` : ""}`}
      width={px}
      height={px}
      viewBox="0 0 32 32"
      role="img"
      aria-label={title}
      shapeRendering="crispEdges"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
