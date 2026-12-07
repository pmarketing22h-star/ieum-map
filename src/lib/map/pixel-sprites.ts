/**
 * Phase 2.2 — free, in-repo / canvas-generated pixel patterns for MapLibre.
 * No paid sprite CDN. Registered via map.addImage after style load.
 */

export const IEUM_PIXEL_IMAGE_IDS = {
  waterWave: "ieum-water-wave",
  parkGrass: "ieum-park-grass",
  woodPixel: "ieum-wood-pixel",
  buildingBrick: "ieum-building-brick",
  tree: "ieum-tree",
} as const;

function mulberry32(seed: number): () => number {
  // Deterministic PRNG (stable across builds) for pixel dithering.
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas 2D unavailable for pixel sprites");
  }
  // Nearest-neighbor feel when scaled by GL.
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function canvasToImageData(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D unavailable");
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** 16×16 blue wave tile — staggered pixel bands. */
export function createWaterWaveImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);

  // Base water.
  ctx.fillStyle = "#2b6f9e";
  ctx.fillRect(0, 0, size, size);

  // Deeper troughs.
  ctx.fillStyle = "#1e4f72";
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 3);
  }

  // Foam dashes with deterministic dithering.
  const rnd = mulberry32(0x0f0a77);
  ctx.fillStyle = "#7ec8e8";
  for (let y = 1; y < size; y += 7) {
    const offset = Math.floor(rnd() * 6);
    for (let x = offset; x < size; x += 10) {
      const w = rnd() > 0.7 ? 4 : 3;
      ctx.fillRect(x, y, w, 1);
    }
  }

  // Secondary ripple bands.
  ctx.fillStyle = "#3f8fbe";
  for (let y = 3; y < size; y += 8) {
    const offset = Math.floor(rnd() * 7);
    for (let x = offset; x < size; x += 12) {
      const w = rnd() > 0.6 ? 3 : 2;
      ctx.fillRect(x, y, w, 1);
    }
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** 32×32 warm park grass tile (higher res => less visible tiling). */
export function createParkGrassImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);

  // Base grass.
  ctx.fillStyle = "#4a7a52";
  ctx.fillRect(0, 0, size, size);

  // Dither blocks.
  const rnd = mulberry32(0x22c0ffee);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.12) {
        ctx.fillStyle = "#3d6846";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.2) {
        ctx.fillStyle = "#6b9a58";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.25) {
        ctx.fillStyle = "#2f5d3b";
        ctx.fillRect(x, y, 1, 2);
      }
    }
  }

  // Sparse bright pixels to feel like “game ground”.
  ctx.fillStyle = "#7acb6b";
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(rnd() * size);
    const y = Math.floor(rnd() * size);
    ctx.fillRect(x, y, 1, 1);
  }

  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** 32×32 wood / forest canopy tile (darker green, deterministic). */
export function createWoodPixelImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = "#3a5f44";
  ctx.fillRect(0, 0, size, size);

  const rnd = mulberry32(0x99aa11cc);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.14) {
        ctx.fillStyle = "#2f4e38";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.22) {
        ctx.fillStyle = "#2a3f30";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.28) {
        ctx.fillStyle = "#527a4f";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  // Occasional canopy streaks.
  ctx.fillStyle = "#4a7a4c";
  for (let i = 0; i < 220; i++) {
    const x = Math.floor(rnd() * size);
    const y = Math.floor(rnd() * size);
    const w = rnd() > 0.7 ? 2 : 1;
    const h = rnd() > 0.75 ? 2 : 1;
    ctx.fillRect(x, y, w, h);
  }

  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** 16×16 sparse pixel tree icon (symbol, not fill). */
export function createTreeImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 16;
  const { canvas, ctx } = createCanvas(size);
  // Transparent background
  ctx.clearRect(0, 0, size, size);
  // Trunk
  ctx.fillStyle = "#6b4a2e";
  ctx.fillRect(7, 11, 2, 4);
  // Canopy blocks
  ctx.fillStyle = "#3f8a4a";
  ctx.fillRect(4, 6, 8, 5);
  ctx.fillStyle = "#56a85c";
  ctx.fillRect(5, 3, 6, 4);
  ctx.fillStyle = "#2e6b38";
  ctx.fillRect(5, 9, 6, 2);
  // Highlight pixel
  ctx.fillStyle = "#9ad48a";
  ctx.fillRect(6, 4, 2, 1);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** 32×32 building brick / block tile (used for pixel-ish building fills). */
export function createBuildingBrickImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);

  // Base (tinted by fill-color in style).
  ctx.fillStyle = "#c4b59a";
  ctx.fillRect(0, 0, size, size);

  // Brick grid.
  const rnd = mulberry32(0x1b1e22);
  const brick = 4; // 8×8 bricks in a 32 tile
  for (let by = 0; by < size; by += brick) {
    for (let bx = 0; bx < size; bx += brick) {
      // Dark mortar border.
      ctx.fillStyle = "#2a241c";
      ctx.fillRect(bx, by, brick, 1);
      ctx.fillRect(bx, by, 1, brick);
      // Brick interior.
      ctx.fillStyle = rnd() > 0.5 ? "#9a8368" : "#b09b7a";
      ctx.fillRect(bx + 1, by + 1, brick - 2, brick - 2);

      // Occasional highlight pixels to feel “pixel painted”.
      if (rnd() > 0.88) {
        ctx.fillStyle = "#efe6c8";
        ctx.fillRect(bx + 2, by + 2, 1, 1);
      }
    }
  }

  // Extra small dither to break perfect grid.
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(rnd() * size);
    const y = Math.floor(rnd() * size);
    ctx.fillStyle = rnd() > 0.5 ? "#2a241c" : "#efe6c8";
    ctx.fillRect(x, y, 1, 1);
  }

  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

export type IeumPixelMapLike = {
  hasImage: (id: string) => boolean;
  addImage: (
    id: string,
    image: ImageData | HTMLImageElement | ImageBitmap,
    options?: { pixelRatio?: number },
  ) => void;
};

/** Register all Phase 2.2 pixel images on a MapLibre map (idempotent). */
export function registerIeumPixelImages(map: IeumPixelMapLike): void {
  const specs: Array<{
    id: string;
    factory: () => { data: ImageData; pixelRatio: number };
  }> = [
    { id: IEUM_PIXEL_IMAGE_IDS.waterWave, factory: createWaterWaveImageData },
    { id: IEUM_PIXEL_IMAGE_IDS.parkGrass, factory: createParkGrassImageData },
    { id: IEUM_PIXEL_IMAGE_IDS.woodPixel, factory: createWoodPixelImageData },
    {
      id: IEUM_PIXEL_IMAGE_IDS.buildingBrick,
      factory: createBuildingBrickImageData,
    },
    { id: IEUM_PIXEL_IMAGE_IDS.tree, factory: createTreeImageData },
  ];

  for (const spec of specs) {
    if (map.hasImage(spec.id)) continue;
    const { data, pixelRatio } = spec.factory();
    map.addImage(spec.id, data, { pixelRatio });
  }
}
