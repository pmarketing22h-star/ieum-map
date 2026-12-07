/**
 * Phase 2.6 — Large unique 16-bit POI sprites (canvas).
 * Display size ≈ canvasDim × icon-size / pixelRatio (pixelRatio = 1).
 * Landmarks redrawn with architectural cues — not upscaled 2.5 blobs.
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
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Soft ground shadow under a sprite. */
function groundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
) {
  px(ctx, "rgba(30,58,47,0.28)", x, y, w, 3);
  px(ctx, "rgba(30,58,47,0.14)", x - 2, y + 2, w + 4, 2);
}

/** N Seoul Tower — 64×96 → ~128px tall at icon-size 1.35. */
export function createNamsanTowerSprite(): ImageData {
  const W = 64;
  const H = 96;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 14, 90, 36);
  // Namsan hill
  px(ctx, "#3f9a3a", 6, 78, 52, 12);
  px(ctx, "#5fbf4a", 10, 74, 44, 8);
  px(ctx, "#7ed45a", 16, 72, 32, 4);
  // Trees on hill
  px(ctx, "#2e7a36", 12, 70, 4, 6);
  px(ctx, "#2e7a36", 48, 71, 4, 5);
  // Plaza / base
  px(ctx, "#cfc0a4", 20, 66, 24, 8);
  px(ctx, "#b7a78c", 20, 66, 24, 2);
  px(ctx, "#e8dcc4", 24, 58, 16, 10);
  px(ctx, "#7ed7ef", 26, 60, 4, 4);
  px(ctx, "#7ed7ef", 34, 60, 4, 4);
  // Stem with bands
  px(ctx, "#8a949e", 28, 22, 8, 36);
  px(ctx, "#c8d0d8", 29, 22, 4, 36);
  px(ctx, "#e8eef4", 30, 22, 2, 36);
  for (let y = 26; y < 56; y += 8) {
    px(ctx, "#6a7480", 28, y, 8, 1);
  }
  // Observation deck (N Tower “bulb”)
  px(ctx, "#c04038", 18, 16, 28, 10);
  px(ctx, "#e85a4a", 20, 17, 24, 7);
  px(ctx, "#fff0e8", 24, 19, 16, 3);
  px(ctx, "#8b2a22", 18, 25, 28, 2);
  // Antenna
  px(ctx, "#d0d8e0", 30, 4, 4, 12);
  px(ctx, "#ff5a45", 29, 2, 6, 3);
  px(ctx, "#fff8ea", 31, 0, 2, 2);
  return toImageData(canvas);
}

/** Gyeongbokgung — wide palace with multi-tier roof. */
export function createGyeongbokgungSprite(): ImageData {
  const W = 88;
  const H = 64;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 8, 58, 72);
  // Stone platform + stairs
  px(ctx, "#a89880", 6, 48, 76, 10);
  px(ctx, "#cfc0a4", 10, 46, 68, 4);
  px(ctx, "#8a7a62", 36, 50, 16, 8);
  // Cream hall walls
  px(ctx, "#f4e7c8", 16, 30, 56, 18);
  px(ctx, "#e8d4a8", 16, 30, 56, 2);
  px(ctx, "#5c3d2e", 16, 46, 56, 2);
  // Columns
  for (const x of [22, 34, 44, 54, 66]) {
    px(ctx, "#6e4628", x, 34, 3, 12);
  }
  // Central door
  px(ctx, "#4a2e18", 40, 36, 10, 12);
  px(ctx, "#c9a227", 43, 40, 2, 2);
  // Multi-tier blue-gray tile roofs
  px(ctx, "#2f4a66", 8, 22, 72, 10);
  px(ctx, "#4a6a8a", 10, 20, 68, 6);
  px(ctx, "#1e3348", 14, 18, 60, 3);
  px(ctx, "#4a6a8a", 20, 12, 48, 8);
  px(ctx, "#2f4a66", 24, 10, 40, 4);
  px(ctx, "#1e3348", 30, 8, 28, 3);
  // Ridge ornaments (dancheong gold)
  px(ctx, "#c9a227", 12, 19, 3, 3);
  px(ctx, "#c9a227", 73, 19, 3, 3);
  px(ctx, "#e85a4a", 42, 6, 4, 3);
  px(ctx, "#c9a227", 40, 5, 8, 2);
  return toImageData(canvas);
}

/** Lotte World Tower — tapered glass spire. */
export function createLotteTowerSprite(): ImageData {
  const W = 40;
  const H = 112;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 6, 106, 28);
  // Podium
  px(ctx, "#d9cbb0", 4, 98, 32, 8);
  px(ctx, "#b7a78c", 4, 98, 32, 2);
  px(ctx, "#7ed7ef", 8, 100, 6, 4);
  px(ctx, "#7ed7ef", 26, 100, 6, 4);
  // Tapered shaft (stepped)
  const bands: Array<[number, number, number]> = [
    [12, 14, 84],
    [13, 12, 70],
    [14, 10, 52],
    [15, 8, 34],
    [16, 6, 18],
    [17, 4, 8],
  ];
  for (const [x, w, h] of bands) {
    const y = 98 - h;
    px(ctx, "#7a96aa", x, y, w, h);
    px(ctx, "#b8d0e4", x + 1, y, Math.max(1, w - 3), h);
    px(ctx, "#5a7488", x + w - 1, y, 1, h);
  }
  // Window rows
  for (let y = 20; y < 96; y += 6) {
    px(ctx, "#e8f4ff", 15, y, 2, 2);
    px(ctx, "#e8f4ff", 20, y, 2, 2);
  }
  // Crown
  px(ctx, "#c5d8e8", 17, 4, 6, 6);
  px(ctx, "#fff8ea", 18, 2, 4, 3);
  return toImageData(canvas);
}

/** 63 Building — golden rectangular tower with crown. */
export function create63BuildingSprite(): ImageData {
  const W = 48;
  const H = 104;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 6, 98, 36);
  px(ctx, "#b7a78c", 4, 94, 40, 6);
  // Golden body
  px(ctx, "#a87828", 10, 14, 28, 82);
  px(ctx, "#d4a84a", 11, 14, 22, 82);
  px(ctx, "#f0d078", 12, 14, 10, 82);
  px(ctx, "#8a6020", 36, 14, 2, 82);
  // Window grid
  for (let y = 18; y < 92; y += 5) {
    px(ctx, "#fff3c0", 14, y, 3, 2);
    px(ctx, "#fff3c0", 22, y, 3, 2);
    px(ctx, "#fff3c0", 30, y, 3, 2);
    px(ctx, "#6a5018", 10, y + 3, 28, 1);
  }
  // Crown / antenna
  px(ctx, "#e8c25a", 12, 8, 24, 8);
  px(ctx, "#fff8d0", 16, 6, 16, 4);
  px(ctx, "#d4a84a", 22, 2, 4, 6);
  px(ctx, "#fff8ea", 23, 0, 2, 2);
  return toImageData(canvas);
}

/** Jamsil Stadium — oval bowl + field. */
export function createJamsilStadiumSprite(): ImageData {
  const W = 96;
  const H = 64;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 12, 56, 72);
  // Outer bowl
  px(ctx, "#8b5a2b", 8, 16, 80, 36);
  px(ctx, "#c8b89a", 12, 18, 72, 30);
  px(ctx, "#e8dcc4", 16, 20, 64, 24);
  // Stands rings
  px(ctx, "#b86a3c", 14, 18, 68, 4);
  px(ctx, "#b86a3c", 14, 44, 68, 4);
  px(ctx, "#a07048", 12, 22, 6, 20);
  px(ctx, "#a07048", 78, 22, 6, 20);
  // Field
  px(ctx, "#5fbf4a", 28, 24, 40, 16);
  px(ctx, "#3f9a3a", 34, 28, 28, 8);
  px(ctx, "#fff8ea", 46, 30, 4, 4);
  // Floodlights
  for (const x of [18, 40, 56, 74]) {
    px(ctx, "#c0c8d0", x, 8, 3, 10);
    px(ctx, "#fff8ea", x - 1, 6, 5, 3);
  }
  return toImageData(canvas);
}

/** Seoul City Hall — glass wave + old brick wing. */
export function createCityHallSprite(): ImageData {
  const W = 80;
  const H = 64;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 8, 58, 64);
  // Old brick wing (historic City Hall)
  px(ctx, "#8f4a28", 4, 28, 28, 28);
  px(ctx, "#b86a3c", 5, 28, 26, 26);
  px(ctx, "#6e3420", 4, 28, 28, 3);
  px(ctx, "#7ed7ef", 8, 36, 6, 6);
  px(ctx, "#7ed7ef", 18, 36, 6, 6);
  px(ctx, "#5c3d2e", 14, 46, 8, 10);
  // New glass wave
  px(ctx, "#5a90b0", 32, 18, 42, 38);
  px(ctx, "#7eb8d8", 34, 16, 38, 38);
  px(ctx, "#a8d4ef", 38, 10, 30, 12);
  px(ctx, "#c8e8f8", 44, 6, 20, 8);
  px(ctx, "#e8f7ff", 48, 4, 12, 4);
  // Window reflections
  for (let y = 22; y < 50; y += 6) {
    px(ctx, "#e8f7ff", 40, y, 8, 2);
    px(ctx, "#5a90b0", 52, y + 2, 10, 2);
  }
  return toImageData(canvas);
}

/** Seoul Station — distinctive green dome (unique vs generic rail). */
export function createSeoulStationSprite(): ImageData {
  const W = 72;
  const H = 64;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 8, 58, 56);
  // Main red-brick / cream body (historic station)
  px(ctx, "#c4a484", 8, 28, 56, 28);
  px(ctx, "#e8dcc4", 10, 30, 52, 24);
  px(ctx, "#8b5a2b", 8, 28, 56, 3);
  // Wings
  px(ctx, "#d9cbb0", 4, 36, 10, 18);
  px(ctx, "#d9cbb0", 58, 36, 10, 18);
  // Windows / arches
  for (const x of [16, 28, 40, 52]) {
    px(ctx, "#7ed7ef", x, 36, 6, 8);
    px(ctx, "#5c3d2e", x, 34, 6, 2);
  }
  // Central entrance
  px(ctx, "#5c3d2e", 30, 42, 12, 14);
  px(ctx, "#c9a227", 34, 48, 4, 2);
  // Green copper dome (iconic)
  px(ctx, "#2e6b38", 22, 10, 28, 18);
  px(ctx, "#3f8a4a", 24, 8, 24, 14);
  px(ctx, "#5fbf4a", 28, 6, 16, 8);
  px(ctx, "#1e4a28", 22, 24, 28, 4);
  px(ctx, "#c9a227", 34, 4, 4, 4);
  // Tiny train
  px(ctx, "#3aa0ef", 6, 54, 16, 4);
  px(ctx, "#1e3a2f", 8, 52, 3, 3);
  return toImageData(canvas);
}

/** Large rail station (non-Seoul). */
export function createRailStationSprite(): ImageData {
  const W = 64;
  const H = 56;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 6, 50, 52);
  px(ctx, "#e8dcc4", 6, 20, 52, 28);
  px(ctx, "#b7a78c", 6, 20, 52, 3);
  px(ctx, "#3f8a4a", 16, 8, 32, 14);
  px(ctx, "#2e6b38", 20, 4, 24, 8);
  px(ctx, "#5c3d2e", 26, 32, 12, 16);
  px(ctx, "#7ed7ef", 10, 28, 8, 8);
  px(ctx, "#7ed7ef", 46, 28, 8, 8);
  px(ctx, "#3aa0ef", 4, 46, 18, 4);
  px(ctx, "#1e3a2f", 6, 44, 3, 3);
  return toImageData(canvas);
}

/** Metro M badge. */
export function createMetroMSprite(): ImageData {
  const { canvas, ctx } = createCanvas(28, 28);
  ctx.clearRect(0, 0, 28, 28);
  px(ctx, "#0d4a7a", 1, 1, 26, 26);
  px(ctx, "#1f6fb8", 2, 2, 24, 24);
  px(ctx, "#3aa0ef", 4, 4, 20, 20);
  // M
  px(ctx, "#ffffff", 6, 6, 3, 16);
  px(ctx, "#ffffff", 19, 6, 3, 16);
  px(ctx, "#ffffff", 9, 6, 3, 6);
  px(ctx, "#ffffff", 16, 6, 3, 6);
  px(ctx, "#ffffff", 12, 10, 4, 6);
  return toImageData(canvas);
}

/** Airport terminal + plane. */
export function createAirportSprite(): ImageData {
  const W = 72;
  const H = 56;
  const { canvas, ctx } = createCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  groundShadow(ctx, 8, 50, 56);
  px(ctx, "#d9e4ee", 6, 24, 44, 24);
  px(ctx, "#9eb6c8", 6, 24, 44, 3);
  px(ctx, "#7ed7ef", 12, 32, 8, 8);
  px(ctx, "#7ed7ef", 26, 32, 8, 8);
  px(ctx, "#c0c8d0", 48, 12, 8, 36);
  px(ctx, "#3aa0ef", 44, 8, 16, 8);
  px(ctx, "#fff8ea", 46, 10, 12, 3);
  // Plane silhouette
  px(ctx, "#ffffff", 54, 36, 14, 4);
  px(ctx, "#ffffff", 60, 30, 4, 14);
  px(ctx, "#c8e8f8", 56, 34, 10, 2);
  px(ctx, "#9eb6c8", 4, 48, 40, 2);
  return toImageData(canvas);
}

export const IEUM_POI_SPRITE_IDS = {
  namsan: "poi-namsan-tower",
  gyeongbokgung: "poi-gyeongbokgung",
  lotte: "poi-lotte-tower",
  sixtyThree: "poi-63-building",
  jamsil: "poi-jamsil-stadium",
  cityHall: "poi-city-hall",
  seoulStation: "poi-seoul-station",
  rail: "poi-rail-station",
  metro: "poi-metro-m",
  airport: "poi-airport",
} as const;

/** Native canvas sizes used for size math / docs. */
export const IEUM_POI_SPRITE_NATIVE: Record<string, { w: number; h: number }> = {
  [IEUM_POI_SPRITE_IDS.namsan]: { w: 64, h: 96 },
  [IEUM_POI_SPRITE_IDS.gyeongbokgung]: { w: 88, h: 64 },
  [IEUM_POI_SPRITE_IDS.lotte]: { w: 40, h: 112 },
  [IEUM_POI_SPRITE_IDS.sixtyThree]: { w: 48, h: 104 },
  [IEUM_POI_SPRITE_IDS.jamsil]: { w: 96, h: 64 },
  [IEUM_POI_SPRITE_IDS.cityHall]: { w: 80, h: 64 },
  [IEUM_POI_SPRITE_IDS.seoulStation]: { w: 72, h: 64 },
  [IEUM_POI_SPRITE_IDS.rail]: { w: 64, h: 56 },
  [IEUM_POI_SPRITE_IDS.metro]: { w: 28, h: 28 },
  [IEUM_POI_SPRITE_IDS.airport]: { w: 72, h: 56 },
};

type MapLike = {
  hasImage: (id: string) => boolean;
  addImage: (
    id: string,
    image: ImageData,
    options?: { pixelRatio?: number },
  ) => void;
  removeImage?: (id: string) => void;
};

/** Register Phase 2.6 POI sprites (replaces older ids when present). */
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
    {
      id: IEUM_POI_SPRITE_IDS.seoulStation,
      factory: createSeoulStationSprite,
    },
    { id: IEUM_POI_SPRITE_IDS.rail, factory: createRailStationSprite },
    { id: IEUM_POI_SPRITE_IDS.metro, factory: createMetroMSprite },
    { id: IEUM_POI_SPRITE_IDS.airport, factory: createAirportSprite },
  ];
  for (const spec of specs) {
    if (map.hasImage(spec.id) && map.removeImage) {
      map.removeImage(spec.id);
    }
    if (!map.hasImage(spec.id)) {
      map.addImage(spec.id, spec.factory(), { pixelRatio: 1 });
    }
  }
}
