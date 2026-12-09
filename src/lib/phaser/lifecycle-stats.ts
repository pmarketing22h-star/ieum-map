/**
 * Phase 8.6.1 — Phaser Game/Scene create counters for MAP black-screen QA.
 * Exposed on window.__IEUM_PHASER_STATS__ in the browser.
 */

export type PhaserLifecycleStats = {
  gameCreates: number;
  sceneCreates: number;
};

const stats: PhaserLifecycleStats = {
  gameCreates: 0,
  sceneCreates: 0,
};

function publishWindow(): void {
  if (typeof window === "undefined") return;
  (
    window as Window & { __IEUM_PHASER_STATS__?: PhaserLifecycleStats }
  ).__IEUM_PHASER_STATS__ = { ...stats };
}

export function notePixelRoomGameCreate(): number {
  stats.gameCreates += 1;
  publishWindow();
  return stats.gameCreates;
}

export function notePixelRoomSceneCreate(): number {
  stats.sceneCreates += 1;
  publishWindow();
  return stats.sceneCreates;
}

export function getPhaserLifecycleStats(): PhaserLifecycleStats {
  return { ...stats };
}

export function resetPhaserLifecycleStats(): void {
  stats.gameCreates = 0;
  stats.sceneCreates = 0;
  publishWindow();
}
