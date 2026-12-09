/**
 * Phase 6.1 — shared interest-match result.
 * Reused by 6.2 purple stars, 6.3 FOR YOU, 7 saves, 8 IEUM CLUB.
 * This phase computes match only — no purple UI / FOR YOU surface.
 */

export interface InterestMatch {
  /** True when member ∩ target tags is non-empty. */
  matched: boolean;
  /** Intersection slugs (stable catalog order not required). */
  matchedTags: string[];
  /** matchedTags.length */
  count: number;
}

export const EMPTY_INTEREST_MATCH: InterestMatch = {
  matched: false,
  matchedTags: [],
  count: 0,
};

/** Max interest tags a room may carry (create UI + DB check). */
export const MAX_ROOM_INTEREST_TAGS = 3;

/** Soft cap on auto-derived event tags (multi-tag OK; avoid spam). */
export const MAX_EVENT_INTEREST_TAGS = 6;
