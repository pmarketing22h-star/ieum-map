/**
 * Phase 8.3 — deterministic interest pixel covers (₩0 static SVG, no Storage).
 */

type CoverPalette = {
  sky: string;
  ground: string;
  accent: string;
  wood: string;
};

const DEFAULT_PALETTE: CoverPalette = {
  sky: "#e6f0dc",
  ground: "#cfe3b8",
  accent: "#1f5c3a",
  wood: "#5a3420",
};

const PALETTES: Record<string, CoverPalette> = {
  cafe: { sky: "#f3e8d4", ground: "#e0d0b4", accent: "#7a4e2d", wood: "#5a3420" },
  dessert: { sky: "#fce8ef", ground: "#f3d4de", accent: "#c45d7a", wood: "#5a3420" },
  food: { sky: "#fff0d8", ground: "#efd9a8", accent: "#c45a2c", wood: "#5a3420" },
  exhibition: { sky: "#e8eef8", ground: "#d4dcec", accent: "#3d5c8a", wood: "#5a3420" },
  music: { sky: "#ece6f6", ground: "#d8d0e8", accent: "#6b4f9a", wood: "#5a3420" },
  performance: { sky: "#f6e8f0", ground: "#e4d0dc", accent: "#8a3d6a", wood: "#5a3420" },
  festival: { sky: "#fff4d0", ground: "#f0e0a0", accent: "#d4881a", wood: "#5a3420" },
  popup_store: { sky: "#e8f6f2", ground: "#cfe8de", accent: "#1f8a6e", wood: "#5a3420" },
  fashion: { sky: "#f4e8f4", ground: "#e4d4e4", accent: "#8a4a7a", wood: "#5a3420" },
  photo: { sky: "#e4eef4", ground: "#ccdce8", accent: "#3a6a8a", wood: "#5a3420" },
  running: { sky: "#e4f4e8", ground: "#c8e4cc", accent: "#2f7a4a", wood: "#5a3420" },
  bike: { sky: "#e0f0f6", ground: "#c4e0ec", accent: "#2a6f8a", wood: "#5a3420" },
  hiking: { sky: "#e8f0dc", ground: "#c8d8a8", accent: "#4a6a2a", wood: "#5a3420" },
  fitness: { sky: "#efe8e0", ground: "#ddd0c4", accent: "#8a4a2a", wood: "#5a3420" },
  travel: { sky: "#e4f2fa", ground: "#c8e0f0", accent: "#2a6ea8", wood: "#5a3420" },
  walk: { sky: "#eef6e4", ground: "#d8e8c4", accent: "#5a8a3a", wood: "#5a3420" },
  movie: { sky: "#ebe6f0", ground: "#d6d0e0", accent: "#4a3a6a", wood: "#5a3420" },
  reading: { sky: "#f4efe4", ground: "#e4d8c4", accent: "#7a5a2a", wood: "#5a3420" },
  game: { sky: "#e6f0f0", ground: "#cce0e0", accent: "#2a7a7a", wood: "#5a3420" },
  pet: { sky: "#fff0e4", ground: "#efdcc8", accent: "#c4783a", wood: "#5a3420" },
  craft: { sky: "#f6ece0", ground: "#e6d4c0", accent: "#8a5a3a", wood: "#5a3420" },
  nature: { sky: "#e4f4dc", ground: "#c4e0b0", accent: "#3a7a3a", wood: "#5a3420" },
  tech: { sky: "#e4eef6", ground: "#ccdce8", accent: "#3a5a8a", wood: "#5a3420" },
  social: { sky: "#eef4e4", ground: "#d8e4c4", accent: "#4f7354", wood: "#5a3420" },
};

function PixelObject({ slug, accent, wood }: { slug: string; accent: string; wood: string }) {
  switch (slug) {
    case "cafe":
      return (
        <>
          <rect x="88" y="70" width="64" height="48" fill="#fff8ea" />
          <rect x="80" y="58" width="80" height="16" fill={accent} />
          <rect x="108" y="86" width="24" height="20" fill={wood} />
          <rect x="96" y="78" width="12" height="12" fill="#7a9e7e" />
          <rect x="132" y="78" width="12" height="12" fill="#e8b84a" />
        </>
      );
    case "dessert":
      return (
        <>
          <rect x="100" y="88" width="40" height="28" fill="#fff8ea" />
          <rect x="96" y="72" width="48" height="20" fill={accent} />
          <rect x="112" y="60" width="16" height="16" fill="#e8b84a" />
          <rect x="108" y="100" width="8" height="16" fill={wood} />
          <rect x="124" y="100" width="8" height="16" fill={wood} />
        </>
      );
    case "music":
      return (
        <>
          <rect x="108" y="56" width="16" height="60" fill={accent} />
          <rect x="124" y="72" width="28" height="20" fill={wood} />
          <rect x="88" y="88" width="28" height="28" fill={accent} />
          <rect x="96" y="96" width="12" height="12" fill="#fff8ea" />
        </>
      );
    case "photo":
      return (
        <>
          <rect x="84" y="68" width="72" height="48" fill="#fff8ea" />
          <rect x="92" y="76" width="56" height="32" fill={accent} />
          <rect x="108" y="84" width="24" height="16" fill="#e8b84a" />
          <rect x="116" y="56" width="16" height="12" fill={wood} />
        </>
      );
    case "running":
    case "walk":
    case "fitness":
      return (
        <>
          <rect x="72" y="100" width="96" height="8" fill={wood} />
          <rect x="96" y="72" width="20" height="28" fill={accent} />
          <rect x="100" y="60" width="12" height="12" fill={wood} />
          <rect x="124" y="80" width="16" height="20" fill="#7a9e7e" />
        </>
      );
    case "bike":
      return (
        <>
          <rect x="84" y="92" width="20" height="20" fill={accent} />
          <rect x="136" y="92" width="20" height="20" fill={accent} />
          <rect x="100" y="80" width="40" height="12" fill={wood} />
          <rect x="116" y="68" width="12" height="16" fill="#7a9e7e" />
        </>
      );
    case "hiking":
    case "nature":
    case "travel":
      return (
        <>
          <rect x="72" y="96" width="40" height="24" fill={accent} />
          <rect x="104" y="80" width="48" height="40" fill="#4f7354" />
          <rect x="136" y="100" width="28" height="20" fill={wood} />
          <rect x="116" y="64" width="16" height="16" fill="#e8b84a" />
        </>
      );
    case "movie":
    case "performance":
    case "festival":
      return (
        <>
          <rect x="80" y="64" width="80" height="52" fill="#fff8ea" />
          <rect x="88" y="72" width="64" height="36" fill={accent} />
          <rect x="108" y="84" width="24" height="12" fill="#e8b84a" />
          <rect x="72" y="116" width="96" height="8" fill={wood} />
        </>
      );
    case "reading":
      return (
        <>
          <rect x="92" y="72" width="56" height="44" fill="#fff8ea" />
          <rect x="100" y="80" width="40" height="28" fill={accent} />
          <rect x="116" y="80" width="4" height="28" fill={wood} />
          <rect x="108" y="64" width="24" height="12" fill="#7a9e7e" />
        </>
      );
    case "game":
    case "tech":
      return (
        <>
          <rect x="88" y="76" width="64" height="40" fill="#fff8ea" />
          <rect x="96" y="84" width="48" height="24" fill={accent} />
          <rect x="104" y="92" width="8" height="8" fill="#e8b84a" />
          <rect x="128" y="92" width="8" height="8" fill="#e8b84a" />
          <rect x="112" y="64" width="16" height="12" fill={wood} />
        </>
      );
    case "pet":
      return (
        <>
          <rect x="100" y="84" width="40" height="28" fill={accent} />
          <rect x="108" y="72" width="24" height="16" fill={wood} />
          <rect x="104" y="68" width="8" height="8" fill={accent} />
          <rect x="128" y="68" width="8" height="8" fill={accent} />
          <rect x="120" y="100" width="12" height="8" fill="#fff8ea" />
        </>
      );
    case "craft":
    case "fashion":
    case "popup_store":
    case "exhibition":
      return (
        <>
          <rect x="96" y="68" width="48" height="48" fill="#fff8ea" />
          <rect x="104" y="76" width="32" height="32" fill={accent} />
          <rect x="112" y="84" width="16" height="16" fill="#e8b84a" />
          <rect x="88" y="108" width="64" height="8" fill={wood} />
        </>
      );
    case "food":
      return (
        <>
          <rect x="96" y="88" width="48" height="24" fill="#fff8ea" />
          <rect x="104" y="72" width="32" height="20" fill={accent} />
          <rect x="112" y="64" width="16" height="12" fill="#e8b84a" />
          <rect x="108" y="100" width="8" height="12" fill={wood} />
          <rect x="124" y="100" width="8" height="12" fill={wood} />
        </>
      );
    default:
      return (
        <>
          <rect x="96" y="72" width="48" height="44" fill="#fff8ea" />
          <rect x="88" y="60" width="64" height="16" fill={accent} />
          <rect x="112" y="88" width="16" height="28" fill={wood} />
          <rect x="104" y="80" width="10" height="10" fill="#7a9e7e" />
          <rect x="126" y="80" width="10" height="10" fill="#e8b84a" />
        </>
      );
  }
}

interface ClubCoverArtProps {
  slug: string | null | undefined;
  title?: string;
  className?: string;
}

export function ClubCoverArt({
  slug,
  title = "클럽 커버",
  className,
}: ClubCoverArtProps) {
  const key = (slug ?? "social").trim() || "social";
  const palette = PALETTES[key] ?? DEFAULT_PALETTE;

  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 140"
      role="img"
      aria-label={title}
    >
      <title>{title}</title>
      <rect width="240" height="140" fill={palette.sky} />
      <rect x="0" y="108" width="240" height="32" fill={palette.ground} />
      <rect x="16" y="20" width="12" height="12" fill="#fff8ea" opacity="0.7" />
      <rect x="200" y="28" width="10" height="10" fill="#fff8ea" opacity="0.55" />
      <PixelObject slug={key} accent={palette.accent} wood={palette.wood} />
      <rect x="48" y="112" width="16" height="16" fill="#3d5c4a" />
      <rect x="52" y="104" width="8" height="8" fill={palette.wood} />
      <rect x="176" y="112" width="16" height="16" fill="#3d5c4a" />
      <rect x="180" y="104" width="8" height="8" fill={palette.wood} />
    </svg>
  );
}
