/**
 * Phase 2.4 — Cozy Pixel World canvas sprites (bright daytime).
 * Free / in-repo only. Registered via map.addImage after style load.
 */

export const IEUM_PIXEL_IMAGE_IDS = {
  grassCity: "ieum-grass-city",
  grassPark: "ieum-grass-park",
  grassForest: "ieum-grass-forest",
  waterWave: "ieum-water-wave",
  buildingWall: "ieum-building-wall",
  treeDeciduous: "ieum-tree-deciduous",
  treeConifer: "ieum-tree-conifer",
  treeFlower: "ieum-tree-flower",
  /** Back-compat aliases used by older style metadata */
  parkGrass: "ieum-grass-park",
  woodPixel: "ieum-grass-forest",
  buildingBrick: "ieum-building-wall",
  tree: "ieum-tree-deciduous",
} as const;

function mulberry32(seed: number): () => number {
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
  if (!ctx) throw new Error("Canvas 2D unavailable for pixel sprites");
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function canvasToImageData(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D unavailable");
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Bright lime city grass — soft dither, not navy void. */
export function createGrassCityImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#8fd96a";
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(0x24c0a1);
  // Soft hill shading bands
  ctx.fillStyle = "#7ec85c";
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y + 5, size, 2);
  }
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.16) {
        ctx.fillStyle = "#6fba52";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.28) {
        ctx.fillStyle = "#a6e87f";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  ctx.fillStyle = "#c5f39a";
  for (let i = 0; i < 48; i++) {
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Park grass — slightly deeper green. */
export function createGrassParkImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#5fbf4a";
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(0x55aa33);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.2) {
        ctx.fillStyle = "#4aa83c";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.32) {
        ctx.fillStyle = "#78d45c";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  // Tiny flower dots
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = rnd() > 0.5 ? "#ff9ec8" : "#ffe066";
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Forest canopy — deep green, soft dither (less tiled). */
export function createGrassForestImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#3f9a3a";
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(0x117744);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.22) {
        ctx.fillStyle = "#2f7a2e";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.35) {
        ctx.fillStyle = "#52b048";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Vivid blue water + white sparkle waves. */
export function createWaterWaveImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#3aa0ef";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#2b86d6";
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 3);
  }
  const rnd = mulberry32(0x0a77ff);
  // Sparkle / foam “V” dashes
  ctx.fillStyle = "#e8f7ff";
  for (let row = 0; row < 5; row++) {
    const y = 2 + row * 6;
    const offset = Math.floor(rnd() * 8);
    for (let x = offset; x < size; x += 10) {
      ctx.fillRect(x, y, 2, 1);
      ctx.fillRect(x + 1, y + 1, 2, 1);
      ctx.fillRect(x + 3, y, 1, 1);
    }
  }
  ctx.fillStyle = "#7ec8ff";
  for (let i = 0; i < 24; i++) {
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Soft cream building wall — roof strip, windows, ground shadow (below chat rooms). */
export function createBuildingWallImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  // Wall body
  ctx.fillStyle = "#e8dcc4";
  ctx.fillRect(0, 0, size, size);
  // Roof band
  ctx.fillStyle = "#b86a3c";
  ctx.fillRect(0, 0, size, 5);
  ctx.fillStyle = "#8f4a28";
  ctx.fillRect(0, 4, size, 1);
  // Soft ground shadow
  ctx.fillStyle = "#c4b49a";
  ctx.fillRect(0, size - 3, size, 3);
  const rnd = mulberry32(0xb00f);
  // Windows with sill shadow
  for (let y = 8; y < size - 6; y += 8) {
    for (let x = 4; x < size - 2; x += 8) {
      const commercial = rnd() > 0.62;
      ctx.fillStyle = commercial ? "#9ec6e8" : "#c5dff5";
      ctx.fillRect(x, y, 3, 3);
      ctx.fillStyle = "#9a8a70";
      ctx.fillRect(x, y + 3, 3, 1);
      if (rnd() > 0.7) {
        ctx.fillStyle = "#fff8ea";
        ctx.fillRect(x + 1, y + 1, 1, 1);
      }
    }
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

function drawTrunk(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "#8b5a2b";
  ctx.fillRect(x, y, 2, 5);
}

/** Plump deciduous tree. */
export function createTreeDeciduousImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 20;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTrunk(ctx, 9, 14);
  ctx.fillStyle = "#3fbf45";
  ctx.fillRect(4, 7, 12, 8);
  ctx.fillStyle = "#5fd65a";
  ctx.fillRect(6, 3, 8, 7);
  ctx.fillStyle = "#2e9a36";
  ctx.fillRect(5, 12, 10, 2);
  ctx.fillStyle = "#b6f09a";
  ctx.fillRect(7, 5, 3, 2);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Conifer / pine. */
export function createTreeConiferImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 20;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTrunk(ctx, 9, 15);
  ctx.fillStyle = "#2f7a3a";
  ctx.fillRect(7, 11, 6, 4);
  ctx.fillRect(6, 8, 8, 4);
  ctx.fillRect(7, 5, 6, 4);
  ctx.fillRect(8, 2, 4, 4);
  ctx.fillStyle = "#4aaa52";
  ctx.fillRect(8, 3, 2, 2);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Flower / blossom tree (pink canopy). */
export function createTreeFlowerImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 20;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTrunk(ctx, 9, 14);
  ctx.fillStyle = "#f2a0c8";
  ctx.fillRect(4, 7, 12, 8);
  ctx.fillStyle = "#ffc0de";
  ctx.fillRect(6, 3, 8, 7);
  ctx.fillStyle = "#e078a8";
  ctx.fillRect(5, 12, 10, 2);
  ctx.fillStyle = "#fff0f7";
  ctx.fillRect(7, 5, 3, 2);
  ctx.fillStyle = "#ffe066";
  ctx.fillRect(10, 8, 1, 1);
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

/** Register Phase 2.4 cozy pixel images (idempotent). */
export function registerIeumPixelImages(map: IeumPixelMapLike): void {
  const specs: Array<{
    id: string;
    factory: () => { data: ImageData; pixelRatio: number };
  }> = [
    { id: IEUM_PIXEL_IMAGE_IDS.grassCity, factory: createGrassCityImageData },
    { id: IEUM_PIXEL_IMAGE_IDS.grassPark, factory: createGrassParkImageData },
    {
      id: IEUM_PIXEL_IMAGE_IDS.grassForest,
      factory: createGrassForestImageData,
    },
    { id: IEUM_PIXEL_IMAGE_IDS.waterWave, factory: createWaterWaveImageData },
    {
      id: IEUM_PIXEL_IMAGE_IDS.buildingWall,
      factory: createBuildingWallImageData,
    },
    {
      id: IEUM_PIXEL_IMAGE_IDS.treeDeciduous,
      factory: createTreeDeciduousImageData,
    },
    {
      id: IEUM_PIXEL_IMAGE_IDS.treeConifer,
      factory: createTreeConiferImageData,
    },
    {
      id: IEUM_PIXEL_IMAGE_IDS.treeFlower,
      factory: createTreeFlowerImageData,
    },
  ];

  for (const spec of specs) {
    if (map.hasImage(spec.id)) continue;
    const { data, pixelRatio } = spec.factory();
    map.addImage(spec.id, data, { pixelRatio });
  }
}
