/**
 * Phase 7 reserved MY ROOM slots — DO NOT implement in 5.4.1.
 * Keep action ids stable in MyRoomActionRail for:
 *   - saved_places
 *   - clubs
 *   - meetups
 *   - furniture_shop
 *
 * This module is a structural placeholder so future work mounts beside
 * wardrobe / profile / interests without reshaping the page shell.
 */
export const MY_ROOM_PHASE7_SLOT_IDS = [
  "saved_places",
  "clubs",
  "meetups",
  "furniture_shop",
] as const;

export type MyRoomPhase7SlotId = (typeof MY_ROOM_PHASE7_SLOT_IDS)[number];
