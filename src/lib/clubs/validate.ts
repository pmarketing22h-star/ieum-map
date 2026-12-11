import { CATALOG_SLUGS_EXPORT, normalizeInterestSlugs } from "./interest-slugs";
import {
  isClubCapacity,
  isClubJoinMode,
  isClubRegionSido,
  type ClubJoinMode,
} from "./regions";
import type { ClubListQuery, CreateClubInput } from "./types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NAME_RE = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9_ ]+$/;
const SIGUNGU_RE = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ·-]+$/;

export function isClubUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

export function parseClubUuid(
  value: string | undefined,
  label = "클럽",
): string | { error: string; code: string } {
  const raw = (value ?? "").trim();
  if (!raw || !isClubUuid(raw)) {
    return { error: `${label} ID가 올바르지 않아요.`, code: "club_id_invalid" };
  }
  return raw;
}

/**
 * Allowlisted create body only — never accept host_user_id / member_count / status.
 */
export function parseCreateClubBody(
  body: unknown,
): CreateClubInput | { error: string; code: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다.", code: "club_bad_request" };
  }
  const record = body as Record<string, unknown>;

  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (name.length < 2 || name.length > 40 || !NAME_RE.test(name)) {
    return {
      error:
        "클럽 이름은 2~40자, 한글·영문·숫자·공백·밑줄만 사용할 수 있어요.",
      code: "club_name_invalid",
    };
  }

  const intro = typeof record.intro === "string" ? record.intro.trim() : "";
  if (intro.length < 1 || intro.length > 280) {
    return {
      error: "소개는 1~280자로 적어 주세요.",
      code: "club_intro_invalid",
    };
  }

  const region_sido =
    typeof record.region_sido === "string"
      ? record.region_sido.trim().toLowerCase()
      : typeof record.regionSido === "string"
        ? record.regionSido.trim().toLowerCase()
        : "";
  if (!isClubRegionSido(region_sido)) {
    return {
      error: "지역(시·도)을 다시 선택해 주세요.",
      code: "club_region_invalid",
    };
  }

  let region_sigungu: string | null = null;
  const sigunguRaw =
    record.region_sigungu ?? record.regionSigungu ?? null;
  if (sigunguRaw != null && sigunguRaw !== "") {
    if (typeof sigunguRaw !== "string") {
      return {
        error: "시·군·구 형식이 올바르지 않아요.",
        code: "club_region_sigungu_invalid",
      };
    }
    const s = sigunguRaw.trim();
    if (region_sido === "online") {
      return {
        error: "온라인 클럽은 시·군·구를 넣을 수 없어요.",
        code: "club_region_sigungu_invalid",
      };
    }
    if (s.length < 2 || s.length > 40 || !SIGUNGU_RE.test(s)) {
      return {
        error: "시·군·구 형식이 올바르지 않아요.",
        code: "club_region_sigungu_invalid",
      };
    }
    region_sigungu = s;
  } else if (region_sido === "online") {
    region_sigungu = null;
  }

  const joinModeRaw =
    typeof record.join_mode === "string"
      ? record.join_mode.trim().toLowerCase()
      : typeof record.joinMode === "string"
        ? record.joinMode.trim().toLowerCase()
        : "";
  if (!isClubJoinMode(joinModeRaw)) {
    return {
      error: "가입 방식은 바로 가입(open) 또는 승인(approval)이어야 해요.",
      code: "club_join_mode_invalid",
    };
  }

  const capacityNum =
    typeof record.capacity === "number"
      ? record.capacity
      : Number(record.capacity);
  if (!Number.isInteger(capacityNum) || !isClubCapacity(capacityNum)) {
    return {
      error: "정원은 10, 20, 30, 50 중 하나여야 해요.",
      code: "club_capacity_invalid",
    };
  }

  const tagsRaw = record.tag_slugs ?? record.tagSlugs ?? record.tags;
  if (!Array.isArray(tagsRaw)) {
    return {
      error: "관심사를 1~3개 선택해 주세요.",
      code: "club_tags_required",
    };
  }
  const rawTags = tagsRaw
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.trim())
    .filter(Boolean);
  if (rawTags.some((s) => !CATALOG_SLUGS_EXPORT.has(s))) {
    return {
      error: "선택할 수 없는 관심사가 포함되어 있어요.",
      code: "club_invalid_interest_tags",
    };
  }
  const tag_slugs = normalizeInterestSlugs(rawTags);
  if (tag_slugs.length < 1 || tag_slugs.length > 3) {
    return {
      error: "관심사는 1~3개여야 해요.",
      code: "club_tags_1_to_3",
    };
  }

  let cover_interest_slug: string | null = null;
  const coverRaw =
    record.cover_interest_slug ?? record.coverInterestSlug ?? null;
  if (coverRaw != null && coverRaw !== "") {
    if (typeof coverRaw !== "string") {
      return {
        error: "커버 관심사는 선택한 태그 중 하나여야 해요.",
        code: "club_cover_must_be_one_of_tags",
      };
    }
    const cover = coverRaw.trim();
    if (!tag_slugs.includes(cover)) {
      return {
        error: "커버 관심사는 선택한 태그 중 하나여야 해요.",
        code: "club_cover_must_be_one_of_tags",
      };
    }
    cover_interest_slug = cover;
  }

  return {
    name,
    intro,
    region_sido,
    region_sigungu,
    join_mode: joinModeRaw,
    capacity: capacityNum,
    tag_slugs,
    cover_interest_slug,
  };
}

export function parseJoinBody(
  body: unknown,
): { message: string | null } | { error: string; code: string } {
  if (body == null || body === "") {
    return { message: null };
  }
  if (typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다.", code: "club_bad_request" };
  }
  const record = body as Record<string, unknown>;
  const raw = record.message;
  if (raw == null || raw === "") return { message: null };
  if (typeof raw !== "string") {
    return {
      error: "가입 신청 메시지가 올바르지 않아요.",
      code: "club_join_message_invalid",
    };
  }
  const message = raw.trim();
  if (message.length > 120) {
    return {
      error: "가입 신청 메시지는 120자까지예요.",
      code: "club_join_message_invalid",
    };
  }
  return { message: message.length ? message : null };
}

export function parseResolveBody(
  body: unknown,
): { approve: boolean } | { error: string; code: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다.", code: "club_bad_request" };
  }
  const record = body as Record<string, unknown>;
  if (!("approve" in record) || record.approve === null) {
    return {
      error: "승인 여부를 알려 주세요.",
      code: "club_approve_required",
    };
  }
  if (typeof record.approve !== "boolean") {
    return {
      error: "승인 여부를 알려 주세요.",
      code: "club_approve_required",
    };
  }
  return { approve: record.approve };
}

export function parseUserIdBody(
  body: unknown,
  field: "userId" | "user_id" | "newHostUserId" | "new_host_user_id",
  missingCode: string,
  missingMessage: string,
): string | { error: string; code: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다.", code: "club_bad_request" };
  }
  const record = body as Record<string, unknown>;
  const raw =
    typeof record[field] === "string"
      ? (record[field] as string)
      : typeof record.userId === "string"
        ? record.userId
        : typeof record.user_id === "string"
          ? record.user_id
          : typeof record.newHostUserId === "string"
            ? record.newHostUserId
            : typeof record.new_host_user_id === "string"
              ? record.new_host_user_id
              : "";
  const id = raw.trim();
  if (!id || !isClubUuid(id)) {
    return { error: missingMessage, code: missingCode };
  }
  return id;
}

export function parseAdminBody(
  body: unknown,
):
  | { userId: string; makeAdmin: boolean }
  | { error: string; code: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다.", code: "club_bad_request" };
  }
  const record = body as Record<string, unknown>;
  const userParsed = parseUserIdBody(
    body,
    "userId",
    "club_admin_user_required",
    "관리자로 지정할 멤버를 선택해 주세요.",
  );
  if (typeof userParsed !== "string") return userParsed;

  if (!("makeAdmin" in record) && !("make_admin" in record)) {
    return {
      error: "관리자 지정 여부를 알려 주세요.",
      code: "club_make_admin_required",
    };
  }
  const raw = record.makeAdmin ?? record.make_admin;
  if (typeof raw !== "boolean") {
    return {
      error: "관리자 지정 여부를 알려 주세요.",
      code: "club_make_admin_required",
    };
  }
  return { userId: userParsed, makeAdmin: raw };
}

export function parseClubListQuery(url: URL): ClubListQuery {
  const pageRaw = Number(url.searchParams.get("page") ?? "1");
  const limitRaw = Number(url.searchParams.get("limit") ?? "20");
  const page =
    Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const limit =
    Number.isFinite(limitRaw) && limitRaw >= 1
      ? Math.min(20, Math.floor(limitRaw))
      : 20;

  const regionRaw = (url.searchParams.get("region_sido") ?? "").trim().toLowerCase();
  const region_sido =
    regionRaw && isClubRegionSido(regionRaw) ? regionRaw : null;

  const joinRaw = (url.searchParams.get("join_mode") ?? "").trim().toLowerCase();
  const join_mode: ClubJoinMode | null = isClubJoinMode(joinRaw)
    ? joinRaw
    : null;

  const tag = (url.searchParams.get("tag") ?? "").trim() || null;
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 40) || null;
  const mine =
    url.searchParams.get("mine") === "1" ||
    url.searchParams.get("mine") === "true";

  return { page, limit, region_sido, join_mode, tag, q, mine };
}

/** Allowlisted chat send body — ignore client sender / id / created_at. */
export function parseClubChatBody(
  body: unknown,
): { body: string } | { error: string; code: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "잘못된 요청입니다.", code: "club_bad_request" };
  }
  const record = body as Record<string, unknown>;
  const raw = typeof record.body === "string" ? record.body : "";
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return { error: "메시지를 입력해 주세요.", code: "club_chat_blank" };
  }
  if (cleaned.length > 160) {
    return {
      error: "메시지는 160자까지 보낼 수 있어요.",
      code: "club_chat_too_long",
    };
  }
  return { body: cleaned };
}

export type ClubMessagesQuery = {
  beforeCreatedAt: string | null;
  beforeId: string | null;
  limit: number;
};

/** Cursor page for list_club_messages — soft default 40, clamp 1–50. */
export function parseClubMessagesQuery(url: URL): ClubMessagesQuery {
  const limitRaw = Number(url.searchParams.get("limit") ?? "40");
  const limit =
    Number.isFinite(limitRaw) && limitRaw >= 1
      ? Math.min(50, Math.floor(limitRaw))
      : 40;

  const beforeCreatedAt =
    (url.searchParams.get("before_created_at") ?? "").trim() || null;
  const beforeIdRaw = (url.searchParams.get("before_id") ?? "").trim();
  const beforeId =
    beforeIdRaw && isClubUuid(beforeIdRaw) ? beforeIdRaw : null;

  return { beforeCreatedAt, beforeId, limit };
}
