/**
 * Phase 6.2 — purple pixel starlight for interest-matched map objects.
 * Additive to mint (active room) / gold (ongoing event). Never replaces status.
 * Clusters omit stars (no per-item anim inside clusters).
 */

/** Soft lavender used by CSS vars / smoke harness. */
export const INTEREST_STAR_PURPLE = "#9b7ec8";
export const INTEREST_STAR_LAVENDER = "rgba(168, 140, 210, 0.45)";

/**
 * 2–3 tiny pixel stars around a matched object.
 * Positions avoid status badges (above center) and stack badges (right).
 */
export function buildInterestStarsHtml(): string {
  return `
    <span class="ieum-interest-stars" aria-hidden="true">
      <span class="ieum-interest-star ieum-interest-star--a"></span>
      <span class="ieum-interest-star ieum-interest-star--b"></span>
      <span class="ieum-interest-star ieum-interest-star--c"></span>
    </span>
  `;
}

/** Class fragment when interest match glow should show. */
export function interestMatchClassPart(matched: boolean | undefined): string {
  return matched ? " is-interest" : "";
}
