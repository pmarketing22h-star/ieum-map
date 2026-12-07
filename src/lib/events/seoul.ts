/**
 * Server-only Seoul Open Data Plaza culturalEventInfo client.
 * Dataset: https://data.seoul.go.kr/dataList/OA-23041/S/1/datasetView.do
 * OpenAPI service: culturalEventInfo (plaza OA-15486 / OA-23041 family).
 * Never import from client components. Never log the raw API key.
 */

import { createHash } from "node:crypto";
import { validateSeoulLotLat } from "./coords";
import { seoulTodayYmd } from "./status";
import type { EventType, IeumEvent } from "./types";
import { sanitizeExternalHttpUrl, sameExternalUrl } from "./urls";

const SEOUL_BASE = "http://openapi.seoul.go.kr:8088";
const SERVICE = "culturalEventInfo";
const PAGE_SIZE = 1000; // plaza max per call
/** Soft ceiling — ~20k rows / 1000 ≈ 20 pages; keep headroom. */
const MAX_PAGES = 22;
const LOOKBACK_DAYS = 14;
const LOOKAHEAD_DAYS = 180;

export class SeoulApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "SeoulApiError";
  }
}

export function getSeoulOpenDataApiKey(): string | null {
  const key = process.env.SEOUL_OPEN_DATA_API_KEY?.trim();
  return key || null;
}

export function isSeoulApiConfigured(): boolean {
  return Boolean(getSeoulOpenDataApiKey());
}

/** Mask auth segment in openapi.seoul.go.kr URLs before any log. */
export function maskSeoulUrl(url: string): string {
  return url.replace(
    /^(https?:\/\/openapi\.seoul\.go\.kr:8088\/)[^/]+/i,
    "$1***",
  );
}

interface SeoulRow {
  CODENAME?: string;
  GUNAME?: string;
  TITLE?: string;
  DATE?: string;
  PLACE?: string;
  ORG_NAME?: string;
  USE_TRGT?: string;
  USE_FEE?: string;
  PLAYER?: string;
  PROGRAM?: string;
  ETC_DESC?: string;
  ORG_LINK?: string;
  MAIN_IMG?: string;
  RGSTDATE?: string;
  TICKET?: string;
  STRTDATE?: string;
  END_DATE?: string;
  THEMECODE?: string;
  LOT?: string;
  LAT?: string;
  IS_FREE?: string;
  HMPG_ADDR?: string;
  INQUIRY?: string;
  PRO_TIME?: string;
}

interface SeoulEnvelope {
  culturalEventInfo?: {
    list_total_count?: number;
    RESULT?: { CODE?: string; MESSAGE?: string };
    row?: SeoulRow | SeoulRow[];
  };
}

function asRows(row: SeoulRow | SeoulRow[] | undefined): SeoulRow[] {
  if (!row) return [];
  return Array.isArray(row) ? row : [row];
}

function addDaysYmd(ymd: string, days: number): string {
  const t = Date.parse(`${ymd}T12:00:00+09:00`) + days * 86_400_000;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(t));
}

/** Parse `2026-12-01 00:00:00.0` or `2026-12-01` → YYYY-MM-DD. */
export function parseSeoulDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function cultCodeFromHomepage(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const code = u.searchParams.get("cultcode");
    return code?.trim() || null;
  } catch {
    return null;
  }
}

function stableSourceId(row: SeoulRow, title: string, startAt: string): string {
  const homepage =
    sanitizeExternalHttpUrl(row.HMPG_ADDR) ??
    sanitizeExternalHttpUrl(row.ORG_LINK);
  const cult = cultCodeFromHomepage(homepage);
  if (cult) return cult;
  const basis = [
    title,
    (row.PLACE ?? "").trim(),
    startAt,
    parseSeoulDate(row.END_DATE) ?? "",
    (row.GUNAME ?? "").trim(),
  ].join("|");
  return createHash("sha1").update(basis).digest("hex").slice(0, 16);
}

/** Map Seoul CODENAME → EventType (sprites + filters). */
export function classifySeoulCodename(codename: string | null | undefined): EventType {
  const code = (codename ?? "").trim();
  if (!code) return "other";

  if (code.startsWith("축제")) return "festival";
  if (
    code === "콘서트" ||
    code === "클래식" ||
    code === "국악" ||
    code === "독주/독창회"
  ) {
    return "concert";
  }
  if (
    code === "뮤지컬/오페라" ||
    code === "연극" ||
    code === "무용"
  ) {
    return "performance";
  }
  if (code === "전시/미술") return "exhibition";
  if (code === "문화교양/강좌" || code === "교육/체험") return "culture";
  return "other";
}

function buildIntro(row: SeoulRow): string | null {
  const parts = [
    (row.PROGRAM ?? "").trim(),
    (row.PLAYER ?? "").trim() ? `출연: ${(row.PLAYER ?? "").trim()}` : "",
    (row.ETC_DESC ?? "").trim(),
    (row.USE_TRGT ?? "").trim() ? `대상: ${(row.USE_TRGT ?? "").trim()}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join("\n") : null;
}

function buildFee(row: SeoulRow): string | null {
  const fee = (row.USE_FEE ?? "").trim();
  const isFree = (row.IS_FREE ?? "").trim();
  if (fee && isFree) return `${isFree} · ${fee}`;
  if (fee) return fee;
  if (isFree) return isFree;
  return null;
}

export function normalizeSeoulRow(
  row: SeoulRow,
  updatedAt: string,
): IeumEvent | null {
  const title = (row.TITLE ?? "").trim();
  if (!title) return null;

  const startAt = parseSeoulDate(row.STRTDATE);
  if (!startAt) return null;
  const endAt = parseSeoulDate(row.END_DATE);

  const coords = validateSeoulLotLat(row.LOT, row.LAT);
  // Map layer forbids plotting without coords — skip unplottable here.
  if (!coords) return null;

  const venue = (row.PLACE ?? "").trim() || null;
  const district = (row.GUNAME ?? "").trim() || null;
  // Seoul OpenAPI has no street/jibun fields — do not invent "서울 …" as address.
  const address = null;

  // HMPG_ADDR = 문화포털 detail; ORG_LINK = org/ticket/homepage (often different).
  const portalUrl = sanitizeExternalHttpUrl(row.HMPG_ADDR);
  const orgUrl = sanitizeExternalHttpUrl(row.ORG_LINK);
  const homepageUrl = portalUrl ?? orgUrl;
  const ticketUrl =
    orgUrl && !sameExternalUrl(orgUrl, homepageUrl) ? orgUrl : null;
  const sourceId = stableSourceId(row, title, startAt);

  const hours =
    (row.PRO_TIME ?? "").trim() ||
    (row.DATE ?? "").trim() ||
    null;

  const imageUrl = (row.MAIN_IMG ?? "").trim() || null;

  return {
    id: `seoul:${sourceId}`,
    title,
    type: classifySeoulCodename(row.CODENAME),
    intro: buildIntro(row),
    venue,
    address,
    roadAddress: null,
    jibunAddress: null,
    district,
    lat: coords.lat,
    lng: coords.lng,
    coordsValidated: true,
    startAt,
    endAt,
    hours,
    hoursKnown: Boolean(hours),
    fee: buildFee(row),
    homepageUrl,
    ticketUrl,
    imageUrl,
    imageLicense: imageUrl ? "공공누리 1유형 (출처표시)" : null,
    source: "seoul",
    sourceId,
    updatedAt,
    status: "scheduled",
    relatedRoomId: null,
  };
}

function keepForFeed(event: IeumEvent, today: string, horizonEnd: string): boolean {
  const end = event.endAt ?? event.startAt;
  if (end < today) return false;
  if (event.startAt > horizonEnd) return false;
  return true;
}

export interface SeoulFetchResult {
  events: IeumEvent[];
  callCount: number;
}

export async function fetchSeoulCulturalEvents(): Promise<SeoulFetchResult> {
  const apiKey = getSeoulOpenDataApiKey();
  if (!apiKey) {
    return { events: [], callCount: 0 };
  }

  const today = seoulTodayYmd();
  const windowStart = addDaysYmd(today, -LOOKBACK_DAYS);
  const horizonEnd = addDaysYmd(today, LOOKAHEAD_DAYS);
  const updatedAt = new Date().toISOString();
  const byId = new Map<string, IeumEvent>();
  let callCount = 0;
  let totalCount = Infinity;

  for (let page = 0; page < MAX_PAGES && page * PAGE_SIZE < totalCount; page++) {
    const startIndex = page * PAGE_SIZE + 1;
    const endIndex = startIndex + PAGE_SIZE - 1;
    const url = `${SEOUL_BASE}/${apiKey}/json/${SERVICE}/${startIndex}/${endIndex}`;
    callCount += 1;

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "network error";
      throw new SeoulApiError(`Seoul OpenAPI fetch failed: ${msg}`);
    }

    if (!res.ok) {
      throw new SeoulApiError(
        `Seoul OpenAPI HTTP ${res.status} (${maskSeoulUrl(url)})`,
      );
    }

    const data = (await res.json()) as SeoulEnvelope;
    const block = data.culturalEventInfo;
    const code = block?.RESULT?.CODE ?? "";
    const message = block?.RESULT?.MESSAGE ?? "Seoul OpenAPI error";

    // INFO-000 success; INFO-200 often empty; ERROR-* fail.
    if (code.startsWith("ERROR")) {
      throw new SeoulApiError(message, code);
    }

    totalCount = Number(block?.list_total_count ?? 0) || 0;
    const rows = asRows(block?.row);
    if (rows.length === 0) break;

    for (const row of rows) {
      const event = normalizeSeoulRow(row, updatedAt);
      if (!event) continue;
      // Drop deep-past / far-future outside feed window.
      const end = event.endAt ?? event.startAt;
      if (end < windowStart) continue;
      if (!keepForFeed(event, today, horizonEnd)) continue;
      byId.set(event.id, event);
    }

    if (endIndex >= totalCount) break;
  }

  return {
    events: Array.from(byId.values()),
    callCount,
  };
}
