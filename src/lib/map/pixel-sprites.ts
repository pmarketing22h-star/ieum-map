/**
 * Phase 2.2 — free, in-repo / canvas-generated pixel patterns for MapLibre.
 * No paid sprite CDN. Registered via map.addImage after style load.
 */

export const IEUM_PIXEL_IMAGE_IDS = {
  waterWave: "ieum-water-wave",
  parkGrass: "ieum-park-grass",
  woodPixel: "ieum-wood-pixel",
  tree: "ieum-tree",
} as const;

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
  const size = 16;
  const { canvas, ctx } = createCanvas(size);
  // Base water
  ctx.fillStyle = "#2b6f9e";
  ctx.fillRect(0, 0, size, size);
  // Deeper troughs
  ctx.fillStyle = "#1f567c";
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 2);
  }
  // Foam / highlight dashes (mint-leaning, sparse)
  ctx.fillStyle = "#7ec8e8";
  for (let row = 0; row < 4; row++) {
    const y = row * 4 + 1;
    const offset = (row % 2) * 4;
    for (let x = offset; x < size; x += 8) {
      ctx.fillRect(x, y, 3, 1);
    }
  }
  // Soft secondary ripple
  ctx.fillStyle = "#3f8fbe";
  for (let row = 0; row < 4; row++) {
    const y = row * 4 + 3;
    const offset = ((row + 1) % 2) * 5;
    for (let x = offset; x < size; x += 8) {
      ctx.fillRect(x, y, 2, 1);
    }
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** 16×16 warm park grass tile. */
export function createParkGrassImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 16;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#4a7a52";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#3d6846";
  for (let y = 0; y < size; y += 4) {
    for (let x = (y / 4) % 2 === 0 ? 0 : 2; x < size; x += 4) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.fillStyle = "#6b9a58";
  for (let i = 0; i < 8; i++) {
    const x = (i * 5) % size;
    const y = (i * 7) % size;
    ctx.fillRect(x, y, 1, 2);
  }
  return { data: canvasToImageData(canvas), pixelRatio: 1 };
}

/** 16×16 wood / forest canopy tile (darker green). */
export function createWoodPixelImageData(): {
  data: ImageData;
  pixelRatio: number;
} {
  const size = 16;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = "#3a5f44";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#2f4e38";
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      if ((x + y) % 8 === 0) ctx.fillRect(x, y, 3, 3);
    }
  }
  ctx.fillStyle = "#527a4f";
  for (let i = 0; i < 6; i++) {
    ctx.fillRect((i * 3) % size, (i * 5) % size, 2, 1);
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
    { id: IEUM_PIXEL_IMAGE_IDS.tree, factory: createTreeImageData },
  ];

  for (const spec of specs) {
    if (map.hasImage(spec.id)) continue;
    const { data, pixelRatio } = spec.factory();
    map.addImage(spec.id, data, { pixelRatio });
  }
}
