/**
 * Phase 2.4 / 3.2 — Stardew-cozy canvas sprites (warm daytime village).
 * ORIGINAL pixel art only — never copy Stardew assets.
 * Free / in-repo. Registered via map.addImage after style load.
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

/** Warm lime city grass — soft Stardew-like meadow dither. */
export function createGrassCityImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#a6e878";
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(0x24c0a1);
  // Soft hill shading bands
  ctx.fillStyle = "#92d466";
  for (let y = 0; y < size; y += 10) {
    ctx.fillRect(0, y + 6, size, 2);
  }
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.12) {
        ctx.fillStyle = "#7ec85c";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.22) {
        ctx.fillStyle = "#b8f08a";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  ctx.fillStyle = "#d4f7a8";
  for (let i = 0; i < 36; i++) {
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  // Sparse flower flecks
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = rnd() > 0.55 ? "#ffb8d8" : "#ffe28a";
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Park grass — softer forest green + gentle flowers. */
export function createGrassParkImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#68c85a";
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(0x55aa33);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.16) {
        ctx.fillStyle = "#52b048";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.28) {
        ctx.fillStyle = "#82dc6a";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  ctx.fillStyle = "#52b048";
  for (let y = 0; y < size; y += 12) {
    ctx.fillRect(0, y + 8, size, 1);
  }
  for (let i = 0; i < 22; i++) {
    const c = rnd();
    ctx.fillStyle = c > 0.66 ? "#ff9ec8" : c > 0.33 ? "#ffe066" : "#fff8ea";
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Forest canopy — soft deep green, less tiled noise. */
export function createGrassForestImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#458f3e";
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(0x117744);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const r = rnd();
      if (r < 0.18) {
        ctx.fillStyle = "#346f30";
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.3) {
        ctx.fillStyle = "#5aad52";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Bright sky-blue water + soft foam sparkles. */
export function createWaterWaveImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#5eb8f5";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#3aa0ef";
  for (let y = 0; y < size; y += 7) {
    ctx.fillRect(0, y, size, 2);
  }
  const rnd = mulberry32(0x0a77ff);
  ctx.fillStyle = "#eef9ff";
  for (let row = 0; row < 4; row++) {
    const y = 3 + row * 7;
    const offset = Math.floor(rnd() * 8);
    for (let x = offset; x < size; x += 11) {
      ctx.fillRect(x, y, 2, 1);
      ctx.fillRect(x + 1, y + 1, 2, 1);
    }
  }
  ctx.fillStyle = "#9ad4ff";
  for (let i = 0; i < 18; i++) {
    ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Soft cream village wall — warm brown roof, sparse windows (less dominance). */
export function createBuildingWallImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#f3e6c8";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#c47a48";
  ctx.fillRect(0, 0, size, 5);
  ctx.fillStyle = "#8f4a28";
  ctx.fillRect(0, 4, size, 1);
  ctx.fillStyle = "#d4c4a4";
  ctx.fillRect(0, size - 3, size, 3);
  const rnd = mulberry32(0xb00f);
  for (let y = 10; y < size - 8; y += 10) {
    for (let x = 6; x < size - 4; x += 10) {
      if (rnd() > 0.55) continue;
      ctx.fillStyle = "#9ec8e8";
      ctx.fillRect(x, y, 3, 3);
      ctx.fillStyle = "#b09a78";
      ctx.fillRect(x, y + 3, 3, 1);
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

/** Plump rounded deciduous tree (Phase 3.2 cozy village). */
export function createTreeDeciduousImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTreeShadow(ctx, 7, 28, 18);
  drawTrunk(ctx, 14, 20);
  // Rounded plump canopy layers
  ctx.fillStyle = "#2e8a36";
  ctx.fillRect(4, 12, 24, 12);
  ctx.fillStyle = "#3fbf45";
  ctx.fillRect(5, 8, 22, 12);
  ctx.fillStyle = "#5fd65a";
  ctx.fillRect(7, 4, 18, 10);
  ctx.fillStyle = "#8ee878";
  ctx.fillRect(10, 3, 12, 6);
  ctx.fillStyle = "#c8f8a8";
  ctx.fillRect(12, 5, 5, 3);
  ctx.fillStyle = "#1e6a28";
  ctx.fillRect(5, 20, 22, 2);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Conifer / pine with soft plump tiers. */
export function createTreeConiferImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTreeShadow(ctx, 8, 28, 16);
  drawTrunk(ctx, 14, 21);
  ctx.fillStyle = "#1e5a28";
  ctx.fillRect(9, 17, 14, 6);
  ctx.fillStyle = "#2f7a3a";
  ctx.fillRect(8, 12, 16, 6);
  ctx.fillRect(10, 7, 12, 6);
  ctx.fillRect(12, 3, 8, 5);
  ctx.fillStyle = "#5aba62";
  ctx.fillRect(14, 4, 4, 3);
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** Flower / blossom tree (soft pink canopy). */
export function createTreeFlowerImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 32;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);
  drawTreeShadow(ctx, 7, 28, 18);
  drawTrunk(ctx, 14, 20);
  ctx.fillStyle = "#e078a8";
  ctx.fillRect(4, 12, 24, 12);
  ctx.fillStyle = "#f2a0c8";
  ctx.fillRect(5, 8, 22, 12);
  ctx.fillStyle = "#ffc0de";
  ctx.fillRect(7, 4, 18, 10);
  ctx.fillStyle = "#fff0f7";
  ctx.fillRect(11, 5, 6, 4);
  ctx.fillStyle = "#ffe066";
  ctx.fillRect(16, 11, 2, 2);
  ctx.fillRect(10, 14, 1, 1);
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
