/**
 * Phase 7.3 — pink pixel save hearts on map objects.
 * Additive personal signal (alongside mint / gold / purple). Never recolors the object.
 * Clusters omit hearts. Places use the same SVG via HTML overlay (MapLibre).
 */

/** Matches Phase 7.2 filled heart + reserved --ieum-event-glow-saved. */
export const SAVE_HEART_PINK = "#E88CA8";

/**
 * Tiny filled pixel heart (9×8), transparent background — no emoji.
 * Positions: CSS places this top-right of event sprites / place overlays.
 */
export function buildSaveHeartHtml(): string {
  return `
    <span class="ieum-save-heart" aria-hidden="true">
      <svg class="ieum-save-heart__art" width="12" height="11" viewBox="0 0 9 8" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
        <rect x="1" y="0" width="2" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="6" y="0" width="2" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="0" y="1" width="4" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="5" y="1" width="4" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="0" y="2" width="9" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="0" y="3" width="9" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="1" y="4" width="7" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="2" y="5" width="5" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="3" y="6" width="3" height="1" fill="${SAVE_HEART_PINK}" />
        <rect x="4" y="7" width="1" height="1" fill="${SAVE_HEART_PINK}" />
      </svg>
    </span>
  `;
}

/** Class fragment when the saved heart should show on an event marker. */
export function savedClassPart(saved: boolean | undefined): string {
  return saved ? " is-saved" : "";
}
