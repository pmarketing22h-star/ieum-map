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

/** One load per member session — canonical_key[] only. */
export async function fetchOwnSavedKeys(
  userId: string,
): Promise<Set<string> | null> {
  try {
    const sb = getSupabaseAuthClient();
    const { data, error } = await sb
      .from("member_saves")
      .select("canonical_key")
      .eq("user_id", userId)
      .limit(500);
    if (error) return null;
    const keys = new Set<string>();
    for (const row of data ?? []) {
      const k = typeof row.canonical_key === "string" ? row.canonical_key.trim() : "";
      if (!k || isMapLayoutKey(k)) continue;
      if (!parseCanonicalKey(k)) continue;
      keys.add(k);
    }
    return keys;
  } catch {
    return null;
  }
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
