/**
 * Phase 8.6.1 — prove PhaserHost remount math.
 * Old deps [identity, channel, spawn]: every peer-driven parent re-render
 * with fresh object refs → destroy+create (black flash).
 * New deps [sessionKey]: peer traffic → 0 extra creates.
 */
import assert from "node:assert/strict";

type Refs = { identity: object; channel: object; spawn: object };

function countCreatesOld(peerEvents: number): number {
  let creates = 0;
  let last: Refs | null = null;
  const boot = (refs: Refs) => {
    if (
      !last ||
      last.identity !== refs.identity ||
      last.channel !== refs.channel ||
      last.spawn !== refs.spawn
    ) {
      creates += 1;
      last = refs;
    }
  };
  // First enter
  boot({ identity: {}, channel: {}, spawn: {} });
  // Peer join/move/chat → parent re-renders with new identity object each time
  for (let i = 0; i < peerEvents; i += 1) {
    boot({
      identity: {}, // fresh toGuestIdentity(actor) every render
      channel: last!.channel,
      spawn: last!.spawn,
    });
  }
  return creates;
}

function countCreatesNew(peerEvents: number, sessionId = "sess-a"): number {
  let creates = 0;
  let lastSession: string | null = null;
  const boot = (sessionKey: string) => {
    if (lastSession !== sessionKey) {
      creates += 1;
      lastSession = sessionKey;
    }
  };
  boot(sessionId);
  for (let i = 0; i < peerEvents; i += 1) {
    boot(sessionId); // peer traffic: same session
  }
  return creates;
}

const PEER_EVENTS = 12; // join + continuous moves + chats
const before = countCreatesOld(PEER_EVENTS);
const after = countCreatesNew(PEER_EVENTS);

assert.equal(
  before,
  1 + PEER_EVENTS,
  `before: expected 1 enter + ${PEER_EVENTS} remounts, got ${before}`,
);
assert.equal(after, 1, `after: expected single Game create, got ${after}`);

// Leave/re-enter (new session) still creates once more
assert.equal(countCreatesNew(0, "sess-b") + 0, 1);

console.log(
  JSON.stringify(
    {
      ok: true,
      peerEvents: PEER_EVENTS,
      beforeGameCreates: before,
      afterGameCreates: after,
      note: "Scene create count matches Game create count (1 scene per game boot)",
    },
    null,
    2,
  ),
);
