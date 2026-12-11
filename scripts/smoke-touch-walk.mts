/**
 * Phase 10.3 — pure math for touch walk-to (arrive / blocked cancel).
 * Mirrors PixelRoomScene walk target logic without booting Phaser.
 */
import assert from "node:assert/strict";

const MOVE_SPEED = 140;
const ARRIVE_EPS = 5;
const BLOCKED_STUCK_FRAMES = 18;
const DT = 1 / 60;

function stepToward(
  x: number,
  y: number,
  tx: number,
  ty: number,
  blocked: boolean,
  state: { blockedFrames: number; lastDist: number },
): {
  x: number;
  y: number;
  done: boolean;
  canceled: boolean;
  state: { blockedFrames: number; lastDist: number };
} {
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= ARRIVE_EPS) {
    return {
      x,
      y,
      done: true,
      canceled: false,
      state: { blockedFrames: 0, lastDist: Number.POSITIVE_INFINITY },
    };
  }
  const nx = dx / dist;
  const ny = dy / dist;
  let nextX = x;
  let nextY = y;
  if (!blocked) {
    nextX = x + nx * MOVE_SPEED * DT;
    nextY = y + ny * MOVE_SPEED * DT;
  }
  const nextDist = Math.hypot(tx - nextX, ty - nextY);
  let blockedFrames = state.blockedFrames;
  let lastDist = state.lastDist;
  if (nextDist >= lastDist - 0.35) {
    blockedFrames += 1;
    if (blockedFrames >= BLOCKED_STUCK_FRAMES) {
      return {
        x: nextX,
        y: nextY,
        done: false,
        canceled: true,
        state: { blockedFrames: 0, lastDist: Number.POSITIVE_INFINITY },
      };
    }
  } else {
    blockedFrames = 0;
  }
  lastDist = nextDist;
  return {
    x: nextX,
    y: nextY,
    done: false,
    canceled: false,
    state: { blockedFrames, lastDist },
  };
}

// Open path: arrive without cancel
{
  let x = 100;
  let y = 100;
  const tx = 220;
  const ty = 100;
  let state = { blockedFrames: 0, lastDist: Number.POSITIVE_INFINITY };
  let arrived = false;
  for (let i = 0; i < 120; i += 1) {
    const step = stepToward(x, y, tx, ty, false, state);
    x = step.x;
    y = step.y;
    state = step.state;
    assert.equal(step.canceled, false);
    if (step.done) {
      arrived = true;
      break;
    }
  }
  assert.equal(arrived, true, "should arrive on open path");
  assert.ok(Math.hypot(tx - x, ty - y) <= ARRIVE_EPS + MOVE_SPEED * DT);
}

// Blocked path: cancel after stuck frames
{
  let x = 100;
  let y = 100;
  const tx = 220;
  const ty = 100;
  let state = { blockedFrames: 0, lastDist: Number.POSITIVE_INFINITY };
  let canceled = false;
  for (let i = 0; i < 40; i += 1) {
    const step = stepToward(x, y, tx, ty, true, state);
    x = step.x;
    y = step.y;
    state = step.state;
    if (step.canceled) {
      canceled = true;
      break;
    }
  }
  assert.equal(canceled, true, "should cancel when blocked");
  assert.equal(x, 100);
  assert.equal(y, 100);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      moveSpeed: MOVE_SPEED,
      arriveEps: ARRIVE_EPS,
      blockedStuckFrames: BLOCKED_STUCK_FRAMES,
    },
    null,
    2,
  ),
);
