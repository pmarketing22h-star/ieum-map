/**
 * Phase 2.5 — Unique hand-made 16-bit POI sprites (canvas).
 * Each landmark has a distinct drawing; stations/metro/airport share type sprites.
 * $0 — no paid asset packs.
 */

function createCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D unavailable for POI sprites");
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function toImageData(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D unavailable");
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function px(
  ctx: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  w = 1,
  h = 1,
) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** N Seoul Tower — needle on Namsan. */
export function createNamsanTowerSprite(): ImageData {
  const { canvas, ctx } = createCanvas(32, 48);
  ctx.clearRect(0, 0, 32, 48);
  // Hill
  px(ctx, "#5fbf4a", 4, 40, 24, 6);
  px(ctx, "#3f9a3a", 8, 38, 16, 3);
  // Base building
  px(ctx, "#d9cbb0", 10, 30, 12, 10);
  px(ctx, "#b7a78c", 10, 30, 12, 2);
  // Stem
  px(ctx, "#c0c8d0", 14, 12, 4, 18);
  px(ctx, "#8a949e", 14, 12, 1, 18);
  // Observation deck
  px(ctx, "#e85a4a", 9, 10, 14, 5);
  px(ctx, "#fff0e8", 11, 11, 10, 2);
  // Spire
  px(ctx, "#e8eef4", 15, 2, 2, 8);
  px(ctx, "#ff5a45", 15, 1, 2, 2);
  return toImageData(canvas);
}

/** Gyeongbokgung — traditional roof. */
export function createGyeongbokgungSprite(): ImageData {
  const { canvas, ctx } = createCanvas(40, 32);
  ctx.clearRect(0, 0, 40, 32);
  // Platform
  px(ctx, "#cfc0a4", 4, 24, 32, 6);
  // Walls
  px(ctx, "#f4e7c8", 8, 16, 24, 10);
  px(ctx, "#5c3d2e", 8, 16, 24, 1);
  // Doors
  px(ctx, "#6e4628", 16, 20, 8, 6);
  // Blue-gray tile roof
  px(ctx, "#4a6a8a", 2, 10, 36, 7);
  px(ctx, "#2f4a66", 4, 8, 32, 3);
  px(ctx, "#1e3348", 10, 6, 20, 3);
  // Ridge ornaments
  px(ctx, "#c9a227", 6, 7, 2, 2);
  px(ctx, "#c9a227", 32, 7, 2, 2);
  return toImageData(canvas);
}

/** Lotte World Tower — slender skyscraper. */
export function createLotteTowerSprite(): ImageData {
  const { canvas, ctx } = createCanvas(20, 56);
  ctx.clearRect(0, 0, 20, 56);
  px(ctx, "#9eb6c8", 6, 8, 8, 44);
  px(ctx, "#c5d8e8", 7, 8, 3, 44);
  px(ctx, "#6a8498", 13, 8, 1, 44);
  // Taper hint
  px(ctx, "#9eb6c8", 7, 4, 6, 4);
  px(ctx, "#9eb6c8", 8, 1, 4, 3);
  px(ctx, "#e8f4ff", 8, 14, 2, 2);
  px(ctx, "#e8f4ff", 8, 24, 2, 2);
  px(ctx, "#e8f4ff", 8, 34, 2, 2);
  px(ctx, "#e8f4ff", 8, 44, 2, 2);
  // Base
  px(ctx, "#d9cbb0", 4, 50, 12, 4);
  return toImageData(canvas);
}

/** 63 Building — golden tower. */
export function create63BuildingSprite(): ImageData {
  const { canvas, ctx } = createCanvas(22, 52);
  ctx.clearRect(0, 0, 22, 52);
  px(ctx, "#d4a84a", 5, 6, 12, 42);
  px(ctx, "#f0d078", 6, 6, 4, 42);
  px(ctx, "#a87828", 15, 6, 2, 42);
  px(ctx, "#fff3c0", 7, 12, 2, 2);
  px(ctx, "#fff3c0", 7, 22, 2, 2);
  px(ctx, "#fff3c0", 7, 32, 2, 2);
  px(ctx, "#fff3c0", 7, 42, 2, 2);
  // Crown
  px(ctx, "#e8c25a", 6, 2, 10, 4);
  px(ctx, "#fff8d0", 8, 1, 6, 2);
  px(ctx, "#b7a78c", 3, 46, 16, 4);
  return toImageData(canvas);
}

/** Jamsil Stadium — oval arena. */
export function createJamsilStadiumSprite(): ImageData {
  const { canvas, ctx } = createCanvas(40, 28);
  ctx.clearRect(0, 0, 40, 28);
  // Outer bowl
  px(ctx, "#c8b89a", 4, 8, 32, 14);
  px(ctx, "#8b5a2b", 4, 8, 32, 2);
  px(ctx, "#8b5a2b", 4, 20, 32, 2);
  // Field
  px(ctx, "#5fbf4a", 10, 11, 20, 8);
  px(ctx, "#3f9a3a", 14, 13, 12, 4);
  // Stands shading
  px(ctx, "#e8dcc4", 6, 10, 4, 8);
  px(ctx, "#e8dcc4", 30, 10, 4, 8);
  // Lights
  px(ctx, "#fff8ea", 8, 5, 2, 3);
  px(ctx, "#fff8ea", 30, 5, 2, 3);
  return toImageData(canvas);
}

/** Seoul City Hall — glass wave + brick. */
export function createCityHallSprite(): ImageData {
  const { canvas, ctx } = createCanvas(36, 30);
  ctx.clearRect(0, 0, 36, 30);
  // Old brick wing
  px(ctx, "#b86a3c", 2, 14, 12, 12);
  px(ctx, "#8f4a28", 2, 14, 12, 2);
  px(ctx, "#7ed7ef", 4, 18, 3, 3);
  px(ctx, "#7ed7ef", 9, 18, 3, 3);
  // Glass wave
  px(ctx, "#7eb8d8", 14, 8, 18, 18);
  px(ctx, "#a8d4ef", 16, 6, 14, 4);
  px(ctx, "#c8e8f8", 18, 4, 10, 3);
  px(ctx, "#5a90b0", 14, 8, 2, 18);
  px(ctx, "#e8f7ff", 20, 12, 4, 2);
  px(ctx, "#e8f7ff", 22, 18, 4, 2);
  return toImageData(canvas);
}

/** Large rail station building. */
export function createRailStationSprite(): ImageData {
  const { canvas, ctx } = createCanvas(36, 28);
  ctx.clearRect(0, 0, 36, 28);
  // Building
  px(ctx, "#e8dcc4", 4, 10, 28, 14);
  px(ctx, "#b7a78c", 4, 10, 28, 2);
  // Green dome / roof
  px(ctx, "#3f8a4a", 10, 4, 16, 7);
  px(ctx, "#2e6b38", 12, 2, 12, 3);
  // Entrance
  px(ctx, "#5c3d2e", 14, 16, 8, 8);
  px(ctx, "#7ed7ef", 6, 14, 4, 4);
  px(ctx, "#7ed7ef", 26, 14, 4, 4);
  // Tiny train hint
  px(ctx, "#3aa0ef", 2, 24, 10, 3);
  px(ctx, "#1e3a2f", 3, 23, 2, 2);
  return toImageData(canvas);
}

/** Metro M square. */
export function createMetroMSprite(): ImageData {
  const { canvas, ctx } = createCanvas(18, 18);
  ctx.clearRect(0, 0, 18, 18);
  px(ctx, "#1f6fb8", 1, 1, 16, 16);
  px(ctx, "#3aa0ef", 2, 2, 14, 14);
  // M
  px(ctx, "#ffffff", 4, 4, 2, 10);
  px(ctx, "#ffffff", 12, 4, 2, 10);
  px(ctx, "#ffffff", 6, 4, 2, 4);
  px(ctx, "#ffffff", 10, 4, 2, 4);
  px(ctx, "#ffffff", 8, 6, 2, 4);
  return toImageData(canvas);
}

/** Airport — terminal + plane glyph. */
export function createAirportSprite(): ImageData {
  const { canvas, ctx } = createCanvas(36, 28);
  ctx.clearRect(0, 0, 36, 28);
  // Terminal
  px(ctx, "#d9e4ee", 4, 12, 22, 12);
  px(ctx, "#9eb6c8", 4, 12, 22, 2);
  px(ctx, "#7ed7ef", 7, 16, 4, 4);
  px(ctx, "#7ed7ef", 14, 16, 4, 4);
  // Control tower
  px(ctx, "#c0c8d0", 24, 6, 4, 18);
  px(ctx, "#3aa0ef", 22, 4, 8, 4);
  // Plane
  px(ctx, "#ffffff", 28, 18, 6, 2);
  px(ctx, "#ffffff", 30, 16, 2, 6);
  px(ctx, "#ffffff", 29, 17, 4, 1);
  return toImageData(canvas);
}

export const IEUM_POI_SPRITE_IDS = {
  namsan: "poi-namsan-tower",
  gyeongbokgung: "poi-gyeongbokgung",
  lotte: "poi-lotte-tower",
  sixtyThree: "poi-63-building",
  jamsil: "poi-jamsil-stadium",
  cityHall: "poi-city-hall",
  rail: "poi-rail-station",
  metro: "poi-metro-m",
  airport: "poi-airport",
} as const;

type MapLike = {
  hasImage: (id: string) => boolean;
  addImage: (
    id: string,
    image: ImageData,
    options?: { pixelRatio?: number },
  ) => void;
};

/** Register all Phase 2.5 POI sprites (idempotent). */
export function registerIeumPoiSprites(map: MapLike): void {
  const specs: Array<{ id: string; factory: () => ImageData }> = [
    { id: IEUM_POI_SPRITE_IDS.namsan, factory: createNamsanTowerSprite },
    {
      id: IEUM_POI_SPRITE_IDS.gyeongbokgung,
      factory: createGyeongbokgungSprite,
    },
    { id: IEUM_POI_SPRITE_IDS.lotte, factory: createLotteTowerSprite },
    { id: IEUM_POI_SPRITE_IDS.sixtyThree, factory: create63BuildingSprite },
    { id: IEUM_POI_SPRITE_IDS.jamsil, factory: createJamsilStadiumSprite },
    { id: IEUM_POI_SPRITE_IDS.cityHall, factory: createCityHallSprite },
    { id: IEUM_POI_SPRITE_IDS.rail, factory: createRailStationSprite },
    { id: IEUM_POI_SPRITE_IDS.metro, factory: createMetroMSprite },
    { id: IEUM_POI_SPRITE_IDS.airport, factory: createAirportSprite },
  ];
  for (const spec of specs) {
    if (map.hasImage(spec.id)) continue;
    map.addImage(spec.id, spec.factory(), { pixelRatio: 1 });
  }
}
