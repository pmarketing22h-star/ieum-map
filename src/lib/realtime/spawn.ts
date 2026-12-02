import type { Facing, LocalPose } from "./types";

/** Shared room center; callers may jitter so peers don't stack. */
export const ROOM_SPAWN_CENTER = { x: 320, y: 240 };

export function createSpawnPose(): LocalPose {
  const jitter = () => (Math.random() - 0.5) * 60;
  return {
    x: ROOM_SPAWN_CENTER.x + jitter(),
    y: ROOM_SPAWN_CENTER.y + jitter(),
    facing: 1 as Facing,
  };
}

export const DEFAULT_SPAWN: LocalPose = {
  x: ROOM_SPAWN_CENTER.x,
  y: ROOM_SPAWN_CENTER.y,
  facing: 1 as Facing,
};
