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
  // Sparse flower flecks to break empty lime voids
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = rnd() > 0.55 ? "#ffb0d0" : "#ffe066";
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Park grass — deeper green + denser flowers. */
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
  // Shade bands
  ctx.fillStyle = "#4aa83c";
  for (let y = 0; y < size; y += 10) {
    ctx.fillRect(0, y + 7, size, 1);
  }
  // Tiny flower dots
  for (let i = 0; i < 28; i++) {
    const c = rnd();
    ctx.fillStyle = c > 0.66 ? "#ff9ec8" : c > 0.33 ? "#ffe066" : "#fff8ea";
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
  ctx.fillRect(x, y, 3, 7);
  ctx.fillStyle = "#6a4420";
  ctx.fillRect(x, y, 1, 7);
}

function drawTreeShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
) {
  ctx.fillStyle = "rgba(30,58,47,0.28)";
  ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = "rgba(30,58,47,0.14)";
  ctx.fillRect(x - 1, y + 1, w + 2, 1);
}

/** Plump deciduous tree (Phase 2.6 richer + shadow). */
export function createTreeDeciduousImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 28;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTreeShadow(ctx, 6, 25, 16);
  drawTrunk(ctx, 12, 18);
  ctx.fillStyle = "#2e9a36";
  ctx.fillRect(5, 10, 18, 10);
  ctx.fillStyle = "#3fbf45";
  ctx.fillRect(6, 8, 16, 10);
  ctx.fillStyle = "#5fd65a";
  ctx.fillRect(8, 4, 12, 9);
  ctx.fillStyle = "#b6f09a";
  ctx.fillRect(10, 6, 4, 3);
  ctx.fillStyle = "#1e6a28";
  ctx.fillRect(6, 16, 16, 2);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Conifer / pine with shadow. */
export function createTreeConiferImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 28;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTreeShadow(ctx, 7, 25, 14);
  drawTrunk(ctx, 12, 19);
  ctx.fillStyle = "#1e5a28";
  ctx.fillRect(9, 15, 10, 5);
  ctx.fillStyle = "#2f7a3a";
  ctx.fillRect(8, 11, 12, 5);
  ctx.fillRect(9, 7, 10, 5);
  ctx.fillRect(10, 3, 8, 5);
  ctx.fillStyle = "#4aaa52";
  ctx.fillRect(12, 4, 3, 3);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Flower / blossom tree (pink canopy + shadow). */
export function createTreeFlowerImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 28;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTreeShadow(ctx, 6, 25, 16);
  drawTrunk(ctx, 12, 18);
  ctx.fillStyle = "#e078a8";
  ctx.fillRect(5, 10, 18, 10);
  ctx.fillStyle = "#f2a0c8";
  ctx.fillRect(6, 8, 16, 10);
  ctx.fillStyle = "#ffc0de";
  ctx.fillRect(8, 4, 12, 9);
  ctx.fillStyle = "#fff0f7";
  ctx.fillRect(10, 6, 4, 3);
  ctx.fillStyle = "#ffe066";
  ctx.fillRect(14, 10, 2, 2);
  ctx.fillRect(9, 12, 1, 1);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

export type IeumPixelMapLike = {
  hasImage: (id: string) => boolean;
  addImage: (
    id: string,
    image: ImageData | HTMLImageElement | ImageBitmap,
    options?: { pixelRatio?: number },
  ) => void;
  removeImage?: (id: string) => void;
};

/** Register cozy pixel images (replaces prior generation when removeImage exists). */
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
    if (map.hasImage(spec.id) && map.removeImage) {
      map.removeImage(spec.id);
    }
    if (map.hasImage(spec.id)) continue;
    const { data, pixelRatio } = spec.factory();
    map.addImage(spec.id, data, { pixelRatio });
  }
}
