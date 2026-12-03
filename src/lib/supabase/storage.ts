import { getSupabaseAnonClient, hasSupabaseEnv } from "./client";

export const ROOM_COVERS_BUCKET = "room-covers";

export const COVER_ALLOWED_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type CoverMime = (typeof COVER_ALLOWED_MIME)[number];

/** Original file pick limit before client compress */
export const COVER_PICK_MAX_BYTES = 3 * 1024 * 1024;
/** Upload limit after compress */
export const COVER_UPLOAD_MAX_BYTES = 500 * 1024;
export const COVER_MAX_EDGE = 1280;

export function isCoverMime(value: string): value is CoverMime {
  return (COVER_ALLOWED_MIME as readonly string[]).includes(value);
}

export function canUploadRoomCover(): boolean {
  return hasSupabaseEnv();
}

function extensionForMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

/** Upload a compressed cover under draft/ — returns public URL. */
export async function uploadRoomCoverDraft(
  file: Blob,
  mime: CoverMime = "image/jpeg",
): Promise<string> {
  if (!hasSupabaseEnv()) {
    throw new Error("Supabase가 설정되지 않아 커버를 올릴 수 없습니다.");
  }
  if (file.size > COVER_UPLOAD_MAX_BYTES) {
    throw new Error("압축 후에도 이미지가 너무 큽니다. 다른 사진을 골라 주세요.");
  }

  const ext = extensionForMime(mime);
  const objectPath = `draft/${crypto.randomUUID()}.${ext}`;
  const client = getSupabaseAnonClient();
  const { error } = await client.storage
    .from(ROOM_COVERS_BUCKET)
    .upload(objectPath, file, {
      contentType: mime,
      upsert: false,
      cacheControl: "3600",
    });

  if (error) {
    throw new Error(
      error.message.includes("Bucket not found")
        ? "room-covers 버킷이 없습니다. Storage 설정을 확인해 주세요."
        : `커버 업로드에 실패했습니다: ${error.message}`,
    );
  }

  const { data } = client.storage
    .from(ROOM_COVERS_BUCKET)
    .getPublicUrl(objectPath);
  return data.publicUrl;
}
