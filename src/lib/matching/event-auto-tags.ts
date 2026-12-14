/**
 * Phase 6.1 — cultural event → interest_tags slugs (same 24 as profile).
 * Sources: Seoul CODENAME + title/intro; TourAPI categories + title/intro.
 * Multi-tag OK. No forced tags when uncertain. Keeps EventType / 5 chips / sprites.
 */

import { normalizeInterestSlugs } from "@/lib/auth/interests";
import type { EventType } from "@/lib/events/types";
import { MAX_EVENT_INTEREST_TAGS } from "./types";

export interface EventAutoTagInput {
  type: EventType;
  title: string;
  intro?: string | null;
  /** Seoul CODENAME or other provider genre label (optional). */
  codename?: string | null;
}

/**
 * High-confidence EventType → primary interest slug.
 * Vague types (culture / other) intentionally omit a forced primary.
 */
export const EVENT_TYPE_PRIMARY_TAG: Partial<Record<EventType, string>> = {
  festival: "festival",
  concert: "music",
  classic: "music",
  performance: "performance",
  exhibition: "exhibition",
  film: "movie",
  sports: "fitness",
  // culture / other → keyword-only (minimize false positives)
};

/**
 * Seoul CODENAME exact → interest slugs (may be multi).
 * Unknown / 기타 → no forced tags from codename alone.
 */
export const SEOUL_CODENAME_TO_TAGS: Record<string, readonly string[]> = {
  콘서트: ["music"],
  독주독창회: ["music"],
  "독주/독창회": ["music"],
  클래식: ["music"],
  국악: ["music", "performance"],
  "뮤지컬/오페라": ["performance", "music"],
  연극: ["performance"],
  무용: ["performance"],
  "전시/미술": ["exhibition"],
  영화: ["movie"],
  "문화교양/강좌": ["reading"],
  "교육/체험": ["craft"],
};

/** Distinctive keyword → slug. Longer / more specific phrases first. */
const KEYWORD_RULES: ReadonlyArray<{ slug: string; needles: readonly string[] }> = [
  { slug: "popup_store", needles: ["팝업스토어", "팝업 스토어", "팝업"] },
  { slug: "festival", needles: ["페스티벌", "축제"] },
  { slug: "performance", needles: ["뮤지컬", "오페라", "연극", "무용", "발레", "공연"] },
  { slug: "exhibition", needles: ["미술관", "갤러리", "전시회", "전시", "미술"] },
  { slug: "music", needles: ["콘서트", "라이브", "밴드", "음악회", "클래식", "국악", "K-POP", "케이팝", "아이돌", "음악"] },
  { slug: "movie", needles: ["시네마", "영화제", "영화", "필름"] },
  { slug: "cafe", needles: ["카페"] },
  { slug: "dessert", needles: ["디저트", "베이커리", "케이크", "디저트카페"] },
  { slug: "food", needles: ["맛집", "먹거리", "푸드", "미식", "음식"] },
  { slug: "fashion", needles: ["패션", "뷰티", "스트리트웨어"] },
  { slug: "photo", needles: ["사진전", "포토존", "사진"] },
  { slug: "running", needles: ["마라톤", "러닝", "런닝"] },
  { slug: "bike", needles: ["자전거", "사이클", "바이크"] },
  { slug: "hiking", needles: ["트레킹", "하이킹", "등산"] },
  { slug: "fitness", needles: ["피트니스", "요가", "스포츠", "운동회", "운동"] },
  { slug: "travel", needles: ["여행", "관광"] },
  { slug: "walk", needles: ["산책", "걷기", "워킹"] },
  { slug: "reading", needles: ["북토크", "독서", "문학", "도서", "책방", "책"] },
  { slug: "game", needles: ["e스포츠", "이스포츠", "게임"] },
  { slug: "pet", needles: ["반려동물", "반려견", "강아지", "고양이"] },
  { slug: "craft", needles: ["핸드메이드", "만들기", "공방", "공예", "체험"] },
  { slug: "nature", needles: ["한강", "자연", "공원", "숲", "캠핑"] },
  { slug: "tech", needles: ["IT·테크", "스타트업", "코딩", "테크", "IT"] },
  { slug: "social", needles: ["소셜 모임", "네트워킹", "번개", "모임"] },
];

function haystackOf(input: EventAutoTagInput): string {
  return [input.codename, input.title, input.intro]
    .map((s) => (s ?? "").trim())
    .filter(Boolean)
    .join("\n");
}

function tagsFromCodename(codename: string | null | undefined): string[] {
  const code = (codename ?? "").trim();
  if (!code) return [];
  if (code.startsWith("축제")) return ["festival"];
  const exact = SEOUL_CODENAME_TO_TAGS[code];
  return exact ? [...exact] : [];
}

function tagsFromKeywords(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  for (const rule of KEYWORD_RULES) {
    if (seen.has(rule.slug)) continue;
    if (rule.needles.some((n) => text.includes(n))) {
      seen.add(rule.slug);
      found.push(rule.slug);
    }
  }
  return found;
}

/**
 * Derive interest slugs for an event. Empty when nothing confident.
 * Does not invent tags; does not change EventType / sprites / filter chips.
 */
export function deriveEventInterestTags(input: EventAutoTagInput): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (slug: string | undefined) => {
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    out.push(slug);
  };

  for (const slug of tagsFromCodename(input.codename)) push(slug);

  const primary = EVENT_TYPE_PRIMARY_TAG[input.type];
  push(primary);

  for (const slug of tagsFromKeywords(haystackOf(input))) push(slug);

  const cleaned = normalizeInterestSlugs(out);
  return cleaned.slice(0, MAX_EVENT_INTEREST_TAGS);
}
