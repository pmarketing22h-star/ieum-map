/**
 * Multi-source event merge + dedupe.
 * Prefer TourAPI when a Seoul row overlaps (TourAPI = nationwide festivals).
 * Ready for additional regional adapters later.
 */

import type { IeumEvent } from "./types";

function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[()[\]{}·・./\\'"″′~～\-—_]/g, "");
}

/** Soft fingerprint: title + venue + start (+ end). */
export function eventDedupeKey(event: IeumEvent): string {
  return [
    normalizeText(event.title),
    normalizeText(event.venue),
    event.startAt,
    event.endAt ?? event.startAt,
  ].join("|");
}

/**
 * Merge provider lists. Later sources lose on key collision.
 * Pass TourAPI first so Seoul duplicates are dropped.
 */
export function mergeEventSources(
  ...lists: IeumEvent[][]
): { events: IeumEvent[]; droppedDuplicates: number } {
  const byKey = new Map<string, IeumEvent>();
  const byId = new Map<string, IeumEvent>();
  let droppedDuplicates = 0;

  for (const list of lists) {
    for (const event of list) {
      if (byId.has(event.id)) {
        droppedDuplicates += 1;
        continue;
      }
      const key = eventDedupeKey(event);
      if (byKey.has(key)) {
        droppedDuplicates += 1;
        continue;
      }
      byKey.set(key, event);
      byId.set(event.id, event);
    }
  }

  return {
    events: Array.from(byId.values()),
    droppedDuplicates,
  };
}
