/**
 * Phase 7 MY ROOM slots.
 * `saved_places` (보물 상자) enabled in Phase 7.4.
 * Still reserved (not in action rail): clubs / meetups / furniture_shop.
 */
export const MY_ROOM_PHASE7_SLOT_IDS = [
  "saved_places",
  "clubs",
  "meetups",
  "furniture_shop",
] as const;

/** Implemented Phase 7 action ids. */
export const MY_ROOM_PHASE7_ENABLED_IDS = ["saved_places"] as const;

export type MyRoomPhase7SlotId = (typeof MY_ROOM_PHASE7_SLOT_IDS)[number];
