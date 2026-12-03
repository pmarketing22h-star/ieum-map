import {
  COVER_MAX_EDGE,
  COVER_PICK_MAX_BYTES,
  COVER_UPLOAD_MAX_BYTES,
  isCoverMime,
  type CoverMime,
} from "@/lib/supabase/storage";

export interface CompressedCover {
  blob: Blob;
  mime: CoverMime;
  previewUrl: string;
  width: number;
  height: number;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 읽지 못했습니다."));
    };
    image.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("이미지 압축에 실패했습니다."));
          return;
        }
        resolve(blob);
      },
      mime,
      quality,
    );
  });
}

/**
 * Client-side resize + compress. Prefers image/webp, falls back to jpeg.
 * Throws Korean error messages suitable for CreateRoomShell.
 */
export async function compressCoverImage(file: File): Promise<CompressedCover> {
  if (!isCoverMime(file.type)) {
    throw new Error("JPEG, PNG, WebP 이미지만 올릴 수 있습니다.");
  }
  if (file.size > COVER_PICK_MAX_BYTES) {
    throw new Error("원본은 3MB 이하만 선택할 수 있습니다.");
  }

  const image = await loadImage(file);
  const scale = Math.min(1, COVER_MAX_EDGE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지 압축에 실패했습니다.");
  ctx.drawImage(image, 0, 0, width, height);

  const preferWebp =
    typeof canvas.toDataURL === "function" &&
    canvas.toDataURL("image/webp").startsWith("data:image/webp");

  const mime: CoverMime = preferWebp ? "image/webp" : "image/jpeg";
  let quality = 0.82;
  let blob = await canvasToBlob(canvas, mime, quality);

  while (blob.size > COVER_UPLOAD_MAX_BYTES && quality > 0.45) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, mime, quality);
  }

  if (blob.size > COVER_UPLOAD_MAX_BYTES) {
    throw new Error("압축 후에도 이미지가 너무 큽니다. 다른 사진을 골라 주세요.");
  }

  const previewUrl = URL.createObjectURL(blob);
  return { blob, mime, previewUrl, width, height };
}
