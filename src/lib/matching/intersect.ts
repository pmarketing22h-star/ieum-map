/**
 * Phase 6.1 — pure intersection matcher.
 * Member interests stay client-local; never query other members' interests.
 */

import { normalizeInterestSlugs } from "@/lib/auth/interests";
import {
  EMPTY_INTEREST_MATCH,
  type InterestMatch,
} from "./types";

/**
 * Match member interest slugs against target (event/room/club) tags.
 * Guests / empty member set → unmatched (generic map).
 */
export function matchInterests(
  memberSlugs: readonly string[] | null | undefined,
  targetSlugs: readonly string[] | null | undefined,
): InterestMatch {
  const member = normalizeInterestSlugs([...(memberSlugs ?? [])]);
  const target = normalizeInterestSlugs([...(targetSlugs ?? [])]);
  if (member.length === 0 || target.length === 0) {
    return EMPTY_INTEREST_MATCH;
  }

  const memberSet = new Set(member);
  const matchedTags = target.filter((slug) => memberSet.has(slug));
  if (matchedTags.length === 0) {
    return EMPTY_INTEREST_MATCH;
  }
  return {
    matched: true,
    matchedTags,
    count: matchedTags.length,
  };
}

/** Convenience: bool-only for glow/filter gates in later phases. */
export function hasInterestMatch(
  memberSlugs: readonly string[] | null | undefined,
  targetSlugs: readonly string[] | null | undefined,
): boolean {
  return matchInterests(memberSlugs, targetSlugs).matched;
}
