/**
 * Phase 6.1 — shared interest matching (events / rooms / future club·saves).
 * Purple stars (6.2) and FOR YOU (6.3) import from here — do not reimplement.
 */

export {
  EMPTY_INTEREST_MATCH,
  MAX_EVENT_INTEREST_TAGS,
  MAX_ROOM_INTEREST_TAGS,
  type InterestMatch,
} from "./types";

export { hasInterestMatch, matchInterests } from "./intersect";

export {
  deriveEventInterestTags,
  EVENT_TYPE_PRIMARY_TAG,
  SEOUL_CODENAME_TO_TAGS,
  type EventAutoTagInput,
} from "./event-auto-tags";

export {
  normalizeRoomInterestSlugs,
  validateRoomInterestSelection,
} from "./room-tags";

export {
  emptyForYouLists,
  rankClubsForYou,
  rankEventsForYou,
  rankRoomsForYou,
  type ForYouClubItem,
  type ForYouEventItem,
  type ForYouRoomItem,
} from "./for-you";
