/**
 * Server-only TourAPI (KorService2) client.
 * Never import from client components. Never log the service key.
 */

import { deriveEventInterestTags } from "@/lib/matching";
import { classifyTourCategories } from "./classify";
import { validateKoreaCoords } from "./coords";
import { seoulTodayYmd, ymdCompactToIso } from "./status";
import type { IeumEvent } from "./types";
import { sanitizeExternalHttpUrl } from "./urls";

const TOUR_BASE = "https://apis.data.go.kr/B551011/KorService2";
const MOBILE_OS = "ETC";
const MOBILE_APP = "IEUMMAP";
const PAGE_SIZE = 100;
/** Soft ceiling per refresh — stay well under 1,000/day across instances. */
const MAX_LIST_PAGES = 8;
const MAX_CALLS_PER_REFRESH = 12;
/** Look back so ongoing festivals that started earlier still appear. */
const LOOKBACK_DAYS = 90;
const LOOKAHEAD_END_PAD_DAYS = 120;

export class TourApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "TourApiError";
  }
}

/** Prefer Decoding serviceKey from data.go.kr (not Encoding). */
export function getTourApiServiceKey(): string | null {
  const key = process.env.TOUR_API_SERVICE_KEY?.trim();
  return key || null;
}

export function isTourApiConfigured(): boolean {
  return Boolean(getTourApiServiceKey());
}

interface TourFestivalItem {
  contentid?: string;
  contenttypeid?: string;
  title?: string;
  addr1?: string;
  addr2?: string;
  eventstartdate?: string;
  eventenddate?: string;
  mapx?: string;
  mapy?: string;
  firstimage?: string;
  firstimage2?: string;
  cpyrhtDivCd?: string;
  tel?: string;
  eventplace?: string;
  overview?: string;
  homepage?: string;
  playtime?: string;
  usetimefestival?: string;
  eventhomepage?: string;
  modifiedtime?: string;
  /** Legacy service classification (still present on list items). */
  cat1?: string;
  cat2?: string;
  cat3?: string;
  /** KorService2 classification system (when returned). */
  lclsSystm1?: string;
  lclsSystm2?: string;
  lclsSystm3?: string;
}

interface TourBody {
  items?: { item?: TourFestivalItem | TourFestivalItem[] };
  numOfRows?: number;
  pageNo?: number;
  totalCount?: number;
}

interface TourEnvelope {
  response?: {
    header?: { resultCode?: string; resultMsg?: string };
    body?: TourBody;
  };
}

function asItemArray(
  item: TourFestivalItem | TourFestivalItem[] | undefined,
): TourFestivalItem[] {
  if (!item) return [];
  return Array.isArray(item) ? item : [item];
}

function stripHtml(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .trim();
  return text || null;
}

function firstHttpUrl(raw: string | null | undefined): string | null {
  // Prefer shared sanitizer (handles HTML wrappers + entity decode).
  return sanitizeExternalHttpUrl(raw) ?? sanitizeExternalHttpUrl(stripHtml(raw));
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

function ymdToCompact(ymd: string): string {
  return ymd.replaceAll("-", "");
}

async function tourGet(
  path: string,
  params: Record<string, string>,
  serviceKey: string,
  callCounter: { n: number },
): Promise<TourEnvelope> {
  if (callCounter.n >= MAX_CALLS_PER_REFRESH) {
    throw new TourApiError("TourAPI call budget exceeded for this refresh");
  }
  callCounter.n += 1;

  const qs = new URLSearchParams({
    ...params,
    MobileOS: MOBILE_OS,
    MobileApp: MOBILE_APP,
    _type: "json",
    serviceKey,
  });

  const url = `${TOUR_BASE}/${path}?${qs.toString()}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    // Avoid Next Data Cache holding the key-bearing URL forever; we own TTL.
    cache: "no-store",
  });

  if (!res.ok) {
    throw new TourApiError(`TourAPI HTTP ${res.status}`);
  }

  const data = (await res.json()) as TourEnvelope;
  const code = data.response?.header?.resultCode;
  const msg = data.response?.header?.resultMsg ?? "TourAPI error";
  if (code && code !== "0000") {
    throw new TourApiError(msg, code);
  }
  return data;
}

export function normalizeFestivalItem(
  item: TourFestivalItem,
  updatedAt: string,
): IeumEvent | null {
  const sourceId = (item.contentid ?? "").trim();
  const title = (item.title ?? "").trim();
  if (!sourceId || !title) return null;

  const startAt = ymdCompactToIso(item.eventstartdate);
  if (!startAt) return null;
  const endAt = ymdCompactToIso(item.eventenddate);

  const coords = validateKoreaCoords(item.mapy, item.mapx);
  const roadAddress = (item.addr1 ?? "").trim() || null;
  const jibunAddress = (item.addr2 ?? "").trim() || null;
  const address =
    [roadAddress, jibunAddress].filter(Boolean).join(" ") || null;
  const venue = (item.eventplace ?? "").trim() || null;

  const imageUrl =
    (item.firstimage ?? "").trim() ||
    (item.firstimage2 ?? "").trim() ||
    null;
  const imageLicense = (item.cpyrhtDivCd ?? "").trim() || null;

  const hours = stripHtml(item.playtime);
  const fee = stripHtml(item.usetimefestival);
  const homepageUrl =
    firstHttpUrl(item.homepage) ?? firstHttpUrl(item.eventhomepage);
  const type = classifyTourCategories({
    cat1: item.cat1,
    cat2: item.cat2,
    cat3: item.cat3,
    lclsSystm1: item.lclsSystm1,
    lclsSystm2: item.lclsSystm2,
    lclsSystm3: item.lclsSystm3,
  });
  const intro = stripHtml(item.overview);
  const interestTags = deriveEventInterestTags({
    type,
    title,
    intro,
    codename: item.cat3 ?? item.cat2 ?? null,
  });

  return {
    id: `tourapi:${sourceId}`,
    title,
    type,
    intro,
    venue,
    address,
    roadAddress,
    jibunAddress,
    district: null,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    coordsValidated: Boolean(coords),
    startAt,
    endAt,
    hours,
    hoursKnown: Boolean(hours),
    fee,
    homepageUrl,
    ticketUrl: null,
    imageUrl,
    imageLicense,
    source: "tourapi",
    sourceId,
    updatedAt,
    status: "scheduled",
    relatedRoomId: null,
    interestTags,
  };
}

function keepForFeed(event: IeumEvent, today: string): boolean {
  const end = event.endAt ?? event.startAt;
  if (end < today) return false;
  return true;
}

export interface TourFetchResult {
  events: IeumEvent[];
  callCount: number;
}

/** Nationwide festival list — validated coords preferred; unplottable kept for detail-only. */
export async function fetchTourFestivals(): Promise<TourFetchResult> {
  const serviceKey = getTourApiServiceKey();
  if (!serviceKey) {
    return { events: [], callCount: 0 };
  }

  const today = seoulTodayYmd();
  const startCompact = ymdToCompact(addDaysYmd(today, -LOOKBACK_DAYS));
  const endCompact = ymdToCompact(addDaysYmd(today, LOOKAHEAD_END_PAD_DAYS));
  const updatedAt = new Date().toISOString();
  const callCounter = { n: 0 };
  const byId = new Map<string, IeumEvent>();

  let pageNo = 1;
  let totalCount = Infinity;

  while (pageNo <= MAX_LIST_PAGES && (pageNo - 1) * PAGE_SIZE < totalCount) {
    const data = await tourGet(
      "searchFestival2",
      {
        numOfRows: String(PAGE_SIZE),
        pageNo: String(pageNo),
        arrange: "A",
        eventStartDate: startCompact,
        eventEndDate: endCompact,
      },
      serviceKey,
      callCounter,
    );

    const body = data.response?.body;
    totalCount = Number(body?.totalCount ?? 0) || 0;
    const items = asItemArray(body?.items?.item);
    if (items.length === 0) break;

    for (const item of items) {
      const event = normalizeFestivalItem(item, updatedAt);
      if (!event) continue;
      if (!keepForFeed(event, today)) continue;
      byId.set(event.id, event);
    }

    if (pageNo * PAGE_SIZE >= totalCount) break;
    pageNo += 1;
  }

  return {
    events: Array.from(byId.values()),
    callCount: callCounter.n,
  };
}

export async function fetchTourFestivalDetail(
  contentId: string,
): Promise<{ event: IeumEvent | null; callCount: number }> {
  const serviceKey = getTourApiServiceKey();
  if (!serviceKey) return { event: null, callCount: 0 };

  const updatedAt = new Date().toISOString();
  const callCounter = { n: 0 };
  const id = contentId.trim();
  if (!id) return { event: null, callCount: 0 };

  const common = await tourGet(
    "detailCommon2",
    {
      contentId: id,
      defaultYN: "Y",
      firstImageYN: "Y",
      areacodeYN: "N",
      // Phase 4.6 — need cat1/2/3 for sprite classification when list omitted them.
      catcodeYN: "Y",
      addrinfoYN: "Y",
      mapinfoYN: "Y",
      overviewYN: "Y",
      numOfRows: "1",
      pageNo: "1",
    },
    serviceKey,
    callCounter,
  );

  const commonItem = asItemArray(common.response?.body?.items?.item)[0];
  if (!commonItem) return { event: null, callCount: callCounter.n };

  let introItem: TourFestivalItem | undefined;
  try {
    const intro = await tourGet(
      "detailIntro2",
      {
        contentId: id,
        contentTypeId: "15",
        numOfRows: "1",
        pageNo: "1",
      },
      serviceKey,
      callCounter,
    );
    introItem = asItemArray(intro.response?.body?.items?.item)[0];
  } catch {
    // Intro is optional enrichment.
  }

  const merged: TourFestivalItem = {
    ...commonItem,
    ...introItem,
    contentid: id,
    contenttypeid: "15",
    eventstartdate:
      introItem?.eventstartdate ?? commonItem.eventstartdate,
    eventenddate: introItem?.eventenddate ?? commonItem.eventenddate,
  };

  const event = normalizeFestivalItem(merged, updatedAt);
  if (event) return { event, callCount: callCounter.n };

  // detailCommon2 often omits festival dates — still return enrichment fields.
  const coords = validateKoreaCoords(merged.mapy, merged.mapx);
  const hours = stripHtml(merged.playtime);
  const roadAddress = (merged.addr1 ?? "").trim() || null;
  const jibunAddress = (merged.addr2 ?? "").trim() || null;
  const title = (merged.title ?? "").trim() || "행사";
  const type = classifyTourCategories({
    cat1: merged.cat1,
    cat2: merged.cat2,
    cat3: merged.cat3,
    lclsSystm1: merged.lclsSystm1,
    lclsSystm2: merged.lclsSystm2,
    lclsSystm3: merged.lclsSystm3,
  });
  const intro = stripHtml(merged.overview);
  return {
    event: {
      id: `tourapi:${id}`,
      title,
      type,
      intro,
      venue: (merged.eventplace ?? "").trim() || null,
      address:
        [roadAddress, jibunAddress].filter(Boolean).join(" ") || null,
      roadAddress,
      jibunAddress,
      district: null,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      coordsValidated: Boolean(coords),
      startAt: "1970-01-01",
      endAt: null,
      hours,
      hoursKnown: Boolean(hours),
      fee: stripHtml(merged.usetimefestival),
      homepageUrl:
        firstHttpUrl(merged.homepage) ?? firstHttpUrl(merged.eventhomepage),
      ticketUrl: null,
      imageUrl:
        (merged.firstimage ?? "").trim() ||
        (merged.firstimage2 ?? "").trim() ||
        null,
      imageLicense: (merged.cpyrhtDivCd ?? "").trim() || null,
      source: "tourapi",
      sourceId: id,
      updatedAt,
      status: "scheduled",
      relatedRoomId: null,
      interestTags: deriveEventInterestTags({
        type,
        title,
        intro,
        codename: merged.cat3 ?? merged.cat2 ?? null,
      }),
    },
    callCount: callCounter.n,
  };
}
