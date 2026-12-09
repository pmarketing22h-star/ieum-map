import type { ClubJoinMode, ClubRegionSido } from "./regions";
import { CLUB_REGION_SIDO } from "./regions";

/** Korean labels for club region_sido allowlist. */
export const CLUB_REGION_LABELS: Record<ClubRegionSido, string> = {
  online: "온라인",
  seoul: "서울",
  busan: "부산",
  daegu: "대구",
  incheon: "인천",
  gwangju: "광주",
  daejeon: "대전",
  ulsan: "울산",
  sejong: "세종",
  gyeonggi: "경기",
  gangwon: "강원",
  chungbuk: "충북",
  chungnam: "충남",
  jeonbuk: "전북",
  jeonnam: "전남",
  gyeongbuk: "경북",
  gyeongnam: "경남",
  jeju: "제주",
};

export const CLUB_JOIN_MODE_LABELS: Record<ClubJoinMode, string> = {
  open: "바로 가입",
  approval: "승인 가입",
};

export const CLUB_ROLE_LABELS: Record<"host" | "admin" | "member", string> = {
  host: "호스트",
  admin: "관리자",
  member: "멤버",
};

export function clubRoleLabel(role: string | null | undefined): string {
  if (role === "host" || role === "admin" || role === "member") {
    return CLUB_ROLE_LABELS[role];
  }
  return "멤버";
}

export function clubRegionLabel(sido: string | null | undefined): string {
  if (!sido) return "지역 미정";
  const key = sido.trim().toLowerCase() as ClubRegionSido;
  return CLUB_REGION_LABELS[key] ?? sido;
}

export function clubJoinModeLabel(mode: string | null | undefined): string {
  if (mode === "open" || mode === "approval") {
    return CLUB_JOIN_MODE_LABELS[mode];
  }
  return mode?.trim() || "가입 방식";
}

export const CLUB_REGION_OPTIONS = CLUB_REGION_SIDO.map((value) => ({
  value,
  label: CLUB_REGION_LABELS[value],
}));
