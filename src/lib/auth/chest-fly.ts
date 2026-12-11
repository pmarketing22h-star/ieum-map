/**
 * Phase 7.4 — MY ROOM 보물 상자 → map deep-link handoff.
 * Carries snapshot coords/title when live origin is missing/ended.
 * Never invents coordinates; only persists what member_saves already stored.
 */

import {
  hasSaveSnapshotCoords,
  placeCanonicalKey,
  type MemberSaveRow,
} from "@/lib/auth/saves";

const STORAGE_KEY = "ieum-chest-fly-v1";

export interface ChestFlyPayload {
  canonical_key: string;
  item_kind: "event" | "place";
  title: string;
  lat: number | null;
  lng: number | null;
  venue_label: string | null;
  event_type: string | null;
  place_kind: string | null;
  start_at: string | null;
  end_at: string | null;
  /** present | ended | missing | ended_missing — UI badge / notice only */
  origin: "present" | "ended" | "missing" | "ended_missing";
  /** ISO timestamp when handoff was written */
  written_at: string;
}

export function buildChestFlyPayload(
  row: MemberSaveRow,
  origin: ChestFlyPayload["origin"],
): ChestFlyPayload {
  return {
    canonical_key: row.canonical_key,
    item_kind: row.item_kind,
    title: row.title,
    lat: hasSaveSnapshotCoords(row) ? row.lat : null,
    lng: hasSaveSnapshotCoords(row) ? row.lng : null,
    venue_label: row.venue_label,
    event_type: row.event_type,
    place_kind: row.place_kind,
    start_at: row.start_at,
    end_at: row.end_at,
    origin,
    written_at: new Date().toISOString(),
  };
}

export function writeChestFly(payload: ChestFlyPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // quota / private mode
  }
}

export function readChestFly(): ChestFlyPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChestFlyPayload>;
    if (
      typeof parsed.canonical_key !== "string" ||
      (parsed.item_kind !== "event" && parsed.item_kind !== "place") ||
      typeof parsed.title !== "string"
    ) {
      return null;
    }
    return {
      canonical_key: parsed.canonical_key,
      item_kind: parsed.item_kind,
      title: parsed.title,
      lat: typeof parsed.lat === "number" ? parsed.lat : null,
      lng: typeof parsed.lng === "number" ? parsed.lng : null,
      venue_label:
        typeof parsed.venue_label === "string" ? parsed.venue_label : null,
      event_type:
        typeof parsed.event_type === "string" ? parsed.event_type : null,
      place_kind:
        typeof parsed.place_kind === "string" ? parsed.place_kind : null,
      start_at: typeof parsed.start_at === "string" ? parsed.start_at : null,
      end_at: typeof parsed.end_at === "string" ? parsed.end_at : null,
      origin:
        parsed.origin === "ended" ||
        parsed.origin === "missing" ||
        parsed.origin === "ended_missing" ||
        parsed.origin === "present"
          ? parsed.origin
          : parsed.origin === "live"
            ? "present" // Phase 7.4 handoff back-compat
            : "missing",
      written_at:
        typeof parsed.written_at === "string"
          ? parsed.written_at
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearChestFly(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Map href for a chest row — null when no coords (button disabled). */
export function chestMapHref(row: MemberSaveRow): string | null {
  if (!hasSaveSnapshotCoords(row)) return null;
  if (row.item_kind === "event") {
    return `/map?event=${encodeURIComponent(row.canonical_key)}`;
  }
  const placeKey = placeCanonicalKey(row.external_id);
  if (!placeKey) return null;
  const geoId = placeKey.slice("place:".length);
  return `/map?place=${encodeURIComponent(geoId)}`;
}

/** Write handoff then return href — caller navigates. */
export function prepareChestMapNavigation(
  row: MemberSaveRow,
  origin: ChestFlyPayload["origin"],
): string | null {
  const href = chestMapHref(row);
  if (!href) return null;
  writeChestFly(buildChestFlyPayload(row, origin));
  return href;
}
