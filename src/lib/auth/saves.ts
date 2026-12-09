/**
 * Phase 7.2 — member_saves client (JWT + RLS only; no service_role).
 * Canonical keys: tourapi:… | seoul:… | place:… — reject event:/cluster: + search ids.
 * INSERT omits id/user_id/created_at/updated_at; no UPDATE/upsert.
 */

import type { IeumEventView } from "@/lib/events/types";
import { sanitizeSaveImageUrl } from "@/lib/auth/save-image";
import { getSupabaseAuthClient } from "@/lib/supabase/auth-client";

export type MemberSaveKind = "event" | "place";
export type MemberSaveSource = "tourapi" | "seoul" | "ieum_poi";

/** Client-writable INSERT columns only (13) — never id/user_id/timestamps. */
export interface MemberSaveInsert {
  item_kind: MemberSaveKind;
  source: MemberSaveSource;
  external_id: string;
  canonical_key: string;
  title: string;
  lat: number | null;
  lng: number | null;
  event_type: string | null;
  place_kind: string | null;
  start_at: string | null;
  end_at: string | null;
  image_url: string | null;
  venue_label: string | null;
}

/** Own-row SELECT shape for MY ROOM 보물 상자 (JWT+RLS). */
export interface MemberSaveRow extends MemberSaveInsert {
  id: string;
  created_at: string;
}

/**
 * Live-join outcome for a saved row (feed/POI ready).
 * `present` = still in live feed/POI index (formerly `"live"`).
 * Panel may also surface transitional UI: loading / checking / error
 * before this classification runs.
 */
export type SaveOriginStatus =
  | "present"
  | "ended"
  | "missing"
  | "ended_missing";

export function memberSaveInsertFromRow(row: MemberSaveRow): MemberSaveInsert {
  return {
    item_kind: row.item_kind,
    source: row.source,
    external_id: row.external_id,
    canonical_key: row.canonical_key,
    title: row.title,
    lat: row.lat,
    lng: row.lng,
    event_type: row.event_type,
    place_kind: row.place_kind,
    start_at: row.start_at,
    end_at: row.end_at,
    image_url: row.image_url,
    venue_label: row.venue_label,
  };
}

export function hasSaveSnapshotCoords(
  row: Pick<MemberSaveInsert, "lat" | "lng">,
): boolean {
  return (
    typeof row.lat === "number" &&
    typeof row.lng === "number" &&
    Number.isFinite(row.lat) &&
    Number.isFinite(row.lng) &&
    row.lat >= -90 &&
    row.lat <= 90 &&
    row.lng >= -180 &&
    row.lng <= 180
  );
}

/**
 * Classify treasure-chest row against live feed / POI index + calendar.
 * Ended keeps the row; missing keeps snapshot; both can apply.
 */
export function classifySaveOrigin(
  row: MemberSaveRow,
  opts: {
    liveEventIds: ReadonlySet<string>;
    livePlaceIds: ReadonlySet<string>;
    todayYmd?: string;
  },
): SaveOriginStatus {
  const ended =
    row.item_kind === "event" &&
    Boolean(row.start_at) &&
    deriveEndedFromSnapshot(row.start_at!, row.end_at, opts.todayYmd);

  let present = false;
  if (row.item_kind === "event") {
    present = opts.liveEventIds.has(row.canonical_key);
  } else {
    present = opts.livePlaceIds.has(row.external_id);
  }

  if (ended && !present) return "ended_missing";
  if (ended) return "ended";
  if (!present) return "missing";
  return "present";
}

function deriveEndedFromSnapshot(
  startAt: string,
  endAt: string | null,
  todayYmd?: string,
): boolean {
  // Inline Asia/Seoul calendar compare — avoid importing status into every bundle path.
  const today =
    todayYmd ??
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  const start = startAt.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return false;
  const endRaw = (endAt ?? start).trim();
  const end = /^\d{4}-\d{2}-\d{2}$/.test(endRaw) ? endRaw : start;
  return end < today;
}

export type SaveToggleResult =
  | { ok: true; saved: boolean; already?: boolean }
  | {
      ok: false;
      saved: boolean;
      reason: string;
      code?:
        | "guest"
        | "invalid_key"
        | "cap"
        | "network"
        | "rls"
        | "unknown";
    };

const PLACE_ID_RE =
  /^(lm|station|metro|airport)-[a-z0-9]+(?:-[a-z0-9]+)*$/i;

export function isMapLayoutKey(key: string): boolean {
  const k = key.trim().toLowerCase();
  return k.startsWith("event:") || k.startsWith("cluster:");
}

export function placeCanonicalKey(geojsonId: string): string | null {
  const id = geojsonId.trim();
  if (!id || id.length > 160) return null;
  if (isMapLayoutKey(id)) return null;
  // Already prefixed
  if (id.startsWith("place:")) {
    const ext = id.slice("place:".length).trim();
    if (!PLACE_ID_RE.test(ext)) return null;
    return `place:${ext}`;
  }
  // Reject Nominatim / Kakao search-style ids (unstable across sessions)
  if (id.startsWith("nominatim:") || id.startsWith("kakao:")) return null;
  if (!PLACE_ID_RE.test(id)) return null;
  return `place:${id}`;
}

export function parseCanonicalKey(key: string): {
  item_kind: MemberSaveKind;
  source: MemberSaveSource;
  external_id: string;
  canonical_key: string;
} | null {
  const raw = key.trim();
  if (!raw || raw.length < 3 || raw.length > 200) return null;
  if (isMapLayoutKey(raw)) return null;

  if (raw.startsWith("tourapi:")) {
    const external_id = raw.slice("tourapi:".length).trim();
    if (!external_id || external_id.length > 160) return null;
    if (isMapLayoutKey(external_id)) return null;
    return {
      item_kind: "event",
      source: "tourapi",
      external_id,
      canonical_key: `tourapi:${external_id}`,
    };
  }
  if (raw.startsWith("seoul:")) {
    const external_id = raw.slice("seoul:".length).trim();
    if (!external_id || external_id.length > 160) return null;
    if (isMapLayoutKey(external_id)) return null;
    return {
      item_kind: "event",
      source: "seoul",
      external_id,
      canonical_key: `seoul:${external_id}`,
    };
  }
  if (raw.startsWith("place:")) {
    const canonical = placeCanonicalKey(raw);
    if (!canonical) return null;
    return {
      item_kind: "place",
      source: "ieum_poi",
      external_id: canonical.slice("place:".length),
      canonical_key: canonical,
    };
  }
  return null;
}

function clipTitle(title: string): string | null {
  const t = title.trim().slice(0, 200);
  return t.length >= 1 ? t : null;
}

function clipOptional(text: string | null | undefined, max: number): string | null {
  if (!text) return null;
  const t = text.trim().slice(0, max);
  return t.length >= 1 ? t : null;
}

function coordsOrNull(
  lat: number | null | undefined,
  lng: number | null | undefined,
  validated?: boolean,
): { lat: number | null; lng: number | null } {
  if (validated === false) return { lat: null, lng: null };
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return { lat: null, lng: null };
  }
  return { lat, lng };
}

/** Build INSERT snapshot from a live event (TourAPI / Seoul only). */
export function snapshotFromEvent(
  event: Pick<
    IeumEventView,
    | "id"
    | "title"
    | "source"
    | "sourceId"
    | "type"
    | "lat"
    | "lng"
    | "coordsValidated"
    | "startAt"
    | "endAt"
    | "imageUrl"
    | "venue"
    | "address"
    | "roadAddress"
    | "district"
  >,
): MemberSaveInsert | null {
  if (event.source !== "tourapi" && event.source !== "seoul") return null;
  // Prefer live event.id (already tourapi:… / seoul:…). Never map layout ids.
  let parsed = parseCanonicalKey(event.id);
  if (!parsed || parsed.item_kind !== "event" || parsed.source !== event.source) {
    const fromSource = parseCanonicalKey(
      `${event.source}:${(event.sourceId || "").trim()}`,
    );
    if (!fromSource || fromSource.source !== event.source) return null;
    parsed = fromSource;
  }
  const title = clipTitle(event.title);
  if (!title) return null;
  const { lat, lng } = coordsOrNull(
    event.lat,
    event.lng,
    event.coordsValidated,
  );
  const venue =
    clipOptional(event.venue, 200) ??
    clipOptional(event.roadAddress, 200) ??
    clipOptional(event.address, 200) ??
    clipOptional(
      event.district ? `서울 ${event.district}` : null,
      200,
    );

  return {
    item_kind: "event",
    source: parsed.source,
    external_id: parsed.external_id,
    canonical_key: parsed.canonical_key,
    title,
    lat,
    lng,
    event_type: clipOptional(event.type, 40),
    place_kind: null,
    start_at: clipOptional(event.startAt, 32),
    end_at: clipOptional(event.endAt, 32),
    image_url: sanitizeSaveImageUrl(event.imageUrl),
    venue_label: venue,
  };
}

export function snapshotFromLandmark(landmark: {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind?: string;
}): MemberSaveInsert | null {
  const canonical = placeCanonicalKey(landmark.id);
  if (!canonical) return null;
  const title = clipTitle(landmark.name);
  if (!title) return null;
  const { lat, lng } = coordsOrNull(landmark.lat, landmark.lng, true);
  return {
    item_kind: "place",
    source: "ieum_poi",
    external_id: canonical.slice("place:".length),
    canonical_key: canonical,
    title,
    lat,
    lng,
    event_type: null,
    place_kind: clipOptional(landmark.kind ?? "landmark", 40),
    start_at: null,
    end_at: null,
    image_url: null,
    venue_label: null,
  };
}

const MEMBER_SAVE_SELECT =
  "id, item_kind, source, external_id, canonical_key, title, lat, lng, event_type, place_kind, start_at, end_at, image_url, venue_label, created_at";

function parseMemberSaveRow(raw: Record<string, unknown>): MemberSaveRow | null {
  const canonical =
    typeof raw.canonical_key === "string" ? raw.canonical_key.trim() : "";
  const parsed = parseCanonicalKey(canonical);
  if (!parsed || isMapLayoutKey(canonical)) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const created_at =
    typeof raw.created_at === "string" ? raw.created_at.trim() : "";
  if (!id || !title || !created_at) return null;
  if (raw.item_kind !== parsed.item_kind || raw.source !== parsed.source) {
    return null;
  }
  const lat =
    typeof raw.lat === "number" && Number.isFinite(raw.lat) ? raw.lat : null;
  const lng =
    typeof raw.lng === "number" && Number.isFinite(raw.lng) ? raw.lng : null;
  return {
    id,
    item_kind: parsed.item_kind,
    source: parsed.source,
    external_id: parsed.external_id,
    canonical_key: parsed.canonical_key,
    title: title.slice(0, 200),
    lat,
    lng,
    event_type:
      typeof raw.event_type === "string" ? raw.event_type.slice(0, 40) : null,
    place_kind:
      typeof raw.place_kind === "string" ? raw.place_kind.slice(0, 40) : null,
    start_at: typeof raw.start_at === "string" ? raw.start_at : null,
    end_at: typeof raw.end_at === "string" ? raw.end_at : null,
    image_url: sanitizeSaveImageUrl(
      typeof raw.image_url === "string" ? raw.image_url : null,
    ),
    venue_label:
      typeof raw.venue_label === "string"
        ? raw.venue_label.trim().slice(0, 200) || null
        : null,
    created_at,
  };
}

/**
 * One shared load per member session — full snapshot rows (≤500) newest-first.
 * Keys Set is derived client-side — no second SELECT for the heart Set.
 */
export async function fetchOwnMemberSaves(
  userId: string,
): Promise<MemberSaveRow[] | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("member_saves")
      .select(MEMBER_SAVE_SELECT)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) return null;
    const rows: MemberSaveRow[] = [];
    const seen = new Set<string>();
    for (const raw of data ?? []) {
      const row = parseMemberSaveRow(raw as Record<string, unknown>);
      if (!row || seen.has(row.canonical_key)) continue;
      seen.add(row.canonical_key);
      rows.push(row);
    }
    return rows;
  } catch {
    return null;
  }
}

/** Derive O(1) heart Set from the shared row load. */
export function savedKeysFromRows(
  rows: readonly MemberSaveRow[] | null | undefined,
): Set<string> {
  const keys = new Set<string>();
  for (const row of rows ?? []) {
    keys.add(row.canonical_key);
  }
  return keys;
}

/** @deprecated Prefer fetchOwnMemberSaves + savedKeysFromRows (one shared load). */
export async function fetchOwnSavedKeys(
  userId: string,
): Promise<Set<string> | null> {
  const rows = await fetchOwnMemberSaves(userId);
  if (!rows) return null;
  return savedKeysFromRows(rows);
}

/** Optimistic local row after successful INSERT (chest list sync). */
export function memberSaveRowFromInsert(
  snapshot: MemberSaveInsert,
  opts?: { id?: string; created_at?: string },
): MemberSaveRow {
  return {
    ...snapshot,
    image_url: sanitizeSaveImageUrl(snapshot.image_url),
    id: opts?.id ?? `local:${snapshot.canonical_key}`,
    created_at: opts?.created_at ?? new Date().toISOString(),
  };
}

async function rowExistsForKey(
  userId: string,
  canonicalKey: string,
): Promise<boolean | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("member_saves")
      .select("canonical_key")
      .eq("user_id", userId)
      .eq("canonical_key", canonicalKey)
      .maybeSingle();
    if (error) return null;
    return Boolean(data?.canonical_key);
  } catch {
    return null;
  }
}

function mapSaveError(message: string): {
  reason: string;
  code: NonNullable<Extract<SaveToggleResult, { ok: false }>["code"]>;
} {
  const m = message.toLowerCase();
  if (m.includes("member_saves_cap_500") || m.includes("54000")) {
    return {
      reason: "저장 한도에 도달했어요 (최대 500개).",
      code: "cap",
    };
  }
  if (
    m.includes("42501") ||
    m.includes("not_authenticated") ||
    m.includes("jwt") ||
    m.includes("permission")
  ) {
    return { reason: "로그인이 필요해요.", code: "rls" };
  }
  if (
    m.includes("member_saves_reject_map_layout_id") ||
    m.includes("member_saves_canonical_mismatch") ||
    m.includes("member_saves_blank") ||
    m.includes("22023")
  ) {
    return { reason: "이 항목은 저장할 수 없어요.", code: "invalid_key" };
  }
  if (
    m.includes("could not find") ||
    m.includes("schema cache") ||
    m.includes("member_saves") && m.includes("does not exist")
  ) {
    return {
      reason:
        "저장 API가 아직 없어요. Preview에 SQL 013이 적용됐는지 확인해 주세요.",
      code: "unknown",
    };
  }
  return {
    reason: `저장 실패: ${message.slice(0, 120)}`,
    code: "unknown",
  };
}

/**
 * INSERT own save. On 23505 treat as already saved (no upsert).
 * Cap path: recheck existence then message.
 */
export async function insertMemberSave(
  userId: string,
  row: MemberSaveInsert,
): Promise<SaveToggleResult> {
  const parsed = parseCanonicalKey(row.canonical_key);
  if (!parsed) {
    return {
      ok: false,
      saved: false,
      reason: "이 항목은 저장할 수 없어요.",
      code: "invalid_key",
    };
  }
  // Enforce shape — never send system columns.
  const payload: MemberSaveInsert = {
    item_kind: parsed.item_kind,
    source: parsed.source,
    external_id: parsed.external_id,
    canonical_key: parsed.canonical_key,
    title: row.title.trim().slice(0, 200),
    lat: row.lat,
    lng: row.lng,
    event_type: row.event_type,
    place_kind: row.place_kind,
    start_at: row.start_at,
    end_at: row.end_at,
    image_url: sanitizeSaveImageUrl(row.image_url),
    venue_label: row.venue_label,
  };

  try {
    const sb = getSupabaseAuthClient();
    const { error } = await sb.from("member_saves").insert(payload);
    if (!error) {
      return { ok: true, saved: true };
    }

    const msg = error.message || "";
    const code = (error as { code?: string }).code || "";

    // Unique violation → already saved
    if (code === "23505" || msg.includes("23505") || /duplicate|unique/i.test(msg)) {
      return { ok: true, saved: true, already: true };
    }

    if (
      msg.includes("member_saves_cap_500") ||
      code === "54000" ||
      msg.includes("54000")
    ) {
      const exists = await rowExistsForKey(userId, payload.canonical_key);
      if (exists) {
        return { ok: true, saved: true, already: true };
      }
      return {
        ok: false,
        saved: false,
        reason: "저장 한도에 도달했어요 (최대 500개).",
        code: "cap",
      };
    }

    const mapped = mapSaveError(msg);
    return { ok: false, saved: false, reason: mapped.reason, code: mapped.code };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      saved: false,
      reason: mapSaveError(msg).reason,
      code: "network",
    };
  }
}

export async function deleteMemberSave(
  userId: string,
  canonicalKey: string,
): Promise<SaveToggleResult> {
  const parsed = parseCanonicalKey(canonicalKey);
  if (!parsed) {
    return {
      ok: false,
      saved: true,
      reason: "이 항목은 저장 해제할 수 없어요.",
      code: "invalid_key",
    };
  }
  try {
    const sb = getSupabaseAuthClient();
    const { error, count } = await sb
      .from("member_saves")
      .delete({ count: "exact" })
      .eq("user_id", userId)
      .eq("canonical_key", parsed.canonical_key);
    if (error) {
      const mapped = mapSaveError(error.message || "");
      return {
        ok: false,
        saved: true,
        reason: mapped.reason,
        code: mapped.code,
      };
    }
    // 0 rows under RLS is still success for UI (already gone).
    void count;
    return { ok: true, saved: false };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      saved: true,
      reason: mapSaveError(msg).reason,
      code: "network",
    };
  }
}
