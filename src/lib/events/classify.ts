/**
 * Phase 4.6 — map provider classification codes → EventType sprites.
 * Prefer specific genres over generic festival. Uncertain → other.
 * Sources: Seoul culturalEventInfo CODENAME; TourAPI cat3 (contentTypeId=15).
 */

import type { EventType } from "./types";

/**
 * Seoul OpenAPI `CODENAME` values observed in plaza/cultural portal docs +
 * Phase 4.3 live samples (교육/체험 included).
 */
export const SEOUL_CODENAME_TO_TYPE: Record<string, EventType> = {
  콘서트: "concert",
  독주독창회: "concert",
  "독주/독창회": "concert",
  클래식: "classic",
  국악: "classic",
  "뮤지컬/오페라": "performance",
  연극: "performance",
  무용: "performance",
  "전시/미술": "exhibition",
  "문화교양/강좌": "culture",
  "교육/체험": "culture",
  영화: "film",
  기타: "other",
};

/** TourAPI legacy cat3 under A02 / A0207–A0208 (contentTypeId 15). */
export const TOUR_CAT3_TO_TYPE: Record<string, EventType> = {
  A02070100: "festival", // 문화관광축제
  A02070200: "festival", // 일반축제
  A02080100: "classic", // 전통공연 → 클래식·국악 계열
  A02080200: "performance", // 연극
  A02080300: "performance", // 뮤지컬
  A02080400: "performance", // 오페라
  A02080500: "exhibition", // 전시회
  A02080600: "other", // 박람회
  A02080700: "other", // 컨벤션
  A02080800: "performance", // 무용
  A02080900: "classic", // 클래식음악회
  A02081000: "concert", // 대중콘서트
  A02081100: "film", // 영화
  A02081200: "sports", // 스포츠경기
  A02081300: "other", // 기타행사
};

/** TourAPI mid category when cat3 missing. */
export const TOUR_CAT2_TO_TYPE: Record<string, EventType> = {
  A0207: "festival",
  A0208: "other", // too broad — only if no cat3
};

export function normalizeSeoulCodename(
  codename: string | null | undefined,
): string {
  return (codename ?? "").trim();
}

/** Map Seoul CODENAME → EventType (sprites + filters). */
export function classifySeoulCodename(
  codename: string | null | undefined,
): EventType {
  const code = normalizeSeoulCodename(codename);
  if (!code) return "other";

  // Festivals are prefixed (축제-문화/예술, 축제-전통/역사, …).
  if (code.startsWith("축제")) return "festival";

  const exact = SEOUL_CODENAME_TO_TYPE[code];
  if (exact) return exact;

  // Unknown Seoul code → other (do not invent festival).
  return "other";
}

export interface TourCategoryCodes {
  cat1?: string | null;
  cat2?: string | null;
  cat3?: string | null;
  /** Newer KorService2 classification (when present on list/detail). */
  lclsSystm1?: string | null;
  lclsSystm2?: string | null;
  lclsSystm3?: string | null;
}

/**
 * TourAPI searchFestival2 / detail items.
 * Specific cat3 wins over generic A0207 festival defaults.
 */
export function classifyTourCategories(codes: TourCategoryCodes): EventType {
  const cat3 = (codes.cat3 ?? "").trim().toUpperCase();
  if (cat3 && TOUR_CAT3_TO_TYPE[cat3]) {
    return TOUR_CAT3_TO_TYPE[cat3]!;
  }

  // lclsSystm3 occasionally echoes legacy cat3 text; try same table.
  const lcls3 = (codes.lclsSystm3 ?? "").trim().toUpperCase();
  if (lcls3 && TOUR_CAT3_TO_TYPE[lcls3]) {
    return TOUR_CAT3_TO_TYPE[lcls3]!;
  }

  const cat2 = (codes.cat2 ?? "").trim().toUpperCase();
  if (cat2 && TOUR_CAT2_TO_TYPE[cat2]) {
    return TOUR_CAT2_TO_TYPE[cat2]!;
  }

  const lcls2 = (codes.lclsSystm2 ?? "").trim().toUpperCase();
  if (lcls2 === "EV01" || lcls2.startsWith("A0207")) return "festival";

  // searchFestival2 without usable category → festival (endpoint semantics).
  return "festival";
}

/** Human label for detail panel / a11y. */
export function eventTypeLabelKo(type: EventType): string {
  switch (type) {
    case "festival":
      return "축제·페스티벌";
    case "concert":
      return "음악·콘서트";
    case "classic":
      return "클래식·국악";
    case "performance":
      return "연극·뮤지컬";
    case "exhibition":
      return "전시·미술";
    case "culture":
      return "교육·체험";
    case "film":
      return "영화·영상";
    case "sports":
      return "스포츠";
    case "other":
    default:
      return "기타";
  }
}

/**
 * CSS modifier for on-map pixel object.
 * Display collapses to the 5 filter chips; API EventType stays detailed.
 * 축제→tent · 음악(concert|classic)→mic · 공연→masks · 전시→frame · 기타→gift
 */
export function eventSpriteModifier(type: EventType): string {
  switch (type) {
    case "festival":
      return "tent";
    case "concert":
    case "classic":
      return "mic";
    case "performance":
      return "masks";
    case "exhibition":
      return "frame";
    case "other":
    case "culture":
    case "film":
    case "sports":
    default:
      return "gift";
  }
}
