/** D9 — 17 KR sido + online (matches SQL 014 clubs_region_sido_check). */
export const CLUB_REGION_SIDO = [
  "online",
  "seoul",
  "busan",
  "daegu",
  "incheon",
  "gwangju",
  "daejeon",
  "ulsan",
  "sejong",
  "gyeonggi",
  "gangwon",
  "chungbuk",
  "chungnam",
  "jeonbuk",
  "jeonnam",
  "gyeongbuk",
  "gyeongnam",
  "jeju",
] as const;

export type ClubRegionSido = (typeof CLUB_REGION_SIDO)[number];

const SIDO_SET = new Set<string>(CLUB_REGION_SIDO);

export function isClubRegionSido(value: string): value is ClubRegionSido {
  return SIDO_SET.has(value);
}

export const CLUB_CAPACITIES = [10, 20, 30, 50] as const;
export type ClubCapacity = (typeof CLUB_CAPACITIES)[number];

export function isClubCapacity(value: number): value is ClubCapacity {
  return (CLUB_CAPACITIES as readonly number[]).includes(value);
}

export const CLUB_JOIN_MODES = ["open", "approval"] as const;
export type ClubJoinMode = (typeof CLUB_JOIN_MODES)[number];

export function isClubJoinMode(value: string): value is ClubJoinMode {
  return value === "open" || value === "approval";
}
