import { validateNickname } from "@/lib/auth/nickname";
import { validateRoomInterestSelection } from "@/lib/matching";
import { isAllowedCoverUrl } from "./cover-url";
import { isRoomCategory, type CreateRoomInput } from "./types";

/**
 * Allowlisted create body fields only. Ignored (never mass-assigned):
 * createdByUserId, host_token_hash / hostTokenHash, occupantCount / occupant_count,
 * id, created_at, and any other unknown keys.
 */
export function parseCreateRoomBody(
  body: unknown,
): CreateRoomInput | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다." };
  }

  const record = body as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const topic = typeof record.topic === "string" ? record.topic.trim() : "";
  const intro = typeof record.intro === "string" ? record.intro.trim() : "";
  const category =
    typeof record.category === "string" ? record.category.trim() : "";
  const lat = typeof record.lat === "number" ? record.lat : Number(record.lat);
  const lng = typeof record.lng === "number" ? record.lng : Number(record.lng);

  let createdByNickname: string | undefined;
  if (record.createdByNickname !== undefined && record.createdByNickname !== null) {
    if (typeof record.createdByNickname !== "string") {
      return { error: "닉네임이 올바르지 않습니다." };
    }
    const raw = record.createdByNickname.trim();
    if (raw) {
      const nick = validateNickname(raw);
      if (!nick.ok) {
        return { error: nick.message ?? "닉네임이 올바르지 않습니다." };
      }
      createdByNickname = nick.value;
    }
  }

  let coverUrl: string | null | undefined;
  if (
    record.coverUrl === null ||
    record.coverUrl === undefined ||
    record.coverUrl === ""
  ) {
    coverUrl = null;
  } else if (typeof record.coverUrl === "string") {
    const trimmed = record.coverUrl.trim();
    if (!isAllowedCoverUrl(trimmed)) {
      return { error: "커버 이미지 URL이 올바르지 않습니다." };
    }
    coverUrl = trimmed;
  } else {
    return { error: "커버 이미지 URL이 올바르지 않습니다." };
  }

  if (!name || name.length > 40) {
    return { error: "방 이름은 1–40자로 입력해 주세요." };
  }
  if (!topic || topic.length > 60) {
    return { error: "한줄 주제는 1–60자로 입력해 주세요." };
  }
  if (!isRoomCategory(category)) {
    return { error: "카테고리를 선택해 주세요." };
  }
  if (!intro || intro.length > 280) {
    return { error: "소개는 1–280자로 입력해 주세요." };
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { error: "지도에서 위치를 선택해 주세요." };
  }
  if (lat < 33 || lat > 39 || lng < 124 || lng > 132) {
    return { error: "서울·한국 근처 위치를 선택해 주세요." };
  }

  let interestSlugs: string[] = [];
  if (record.interestSlugs !== undefined && record.interestSlugs !== null) {
    if (!Array.isArray(record.interestSlugs)) {
      return { error: "관심사 태그가 올바르지 않습니다." };
    }
    const raw = record.interestSlugs.map((v) =>
      typeof v === "string" ? v : String(v),
    );
    const checked = validateRoomInterestSelection(raw);
    if (!checked.ok) {
      return {
        error:
          checked.reason === "too_many"
            ? "관심사는 최대 3개까지 고를 수 있어요."
            : "선택할 수 없는 관심사가 있어요.",
      };
    }
    interestSlugs = checked.slugs;
  }

  // Explicit allowlist return — never spread `record`.
  return {
    name,
    topic,
    category,
    intro,
    lat,
    lng,
    createdByNickname,
    coverUrl,
    interestSlugs,
  };
}
