import { NextResponse } from "next/server";
import type { PlaceSearchResult } from "@/lib/map/types";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const KAKAO_KEYWORD_URL =
  "https://dapi.kakao.com/v2/local/search/keyword.json";
/** Phase 9.1.2 — road / lot / building address lookup (same free Kakao Local key). */
const KAKAO_ADDRESS_URL =
  "https://dapi.kakao.com/v2/local/search/address.json";
const USER_AGENT =
  "IEUM-MAP/0.1 (Seoul social map demo; contact: ieum-map@localhost)";
const MAX_LIMIT = 5;
const MIN_QUERY_LEN = 1;
const MAX_QUERY_LEN = 120;

/** Simple in-memory rate limit: 1 request / IP / second (Nominatim policy). */
const lastRequestByIp = new Map<string, number>();
const RATE_LIMIT_MS = 1100;

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

function clampLimit(raw: string | null): number {
  const n = Number.parseInt(raw ?? "5", 10);
  if (!Number.isFinite(n) || n < 1) return MAX_LIMIT;
  return Math.min(MAX_LIMIT, n);
}

interface NominatimItem {
  place_id?: number | string;
  display_name?: string;
  lat?: string;
  lon?: string;
  name?: string;
  type?: string;
  class?: string;
  address?: Record<string, string>;
}

interface KakaoKeywordDocument {
  id?: string;
  place_name?: string;
  address_name?: string;
  road_address_name?: string;
  category_name?: string;
  x?: string;
  y?: string;
}

interface KakaoAddressDocument {
  address_name?: string;
  address_type?: string;
  x?: string;
  y?: string;
  address?: {
    address_name?: string;
    region_3depth_name?: string;
    main_address_no?: string;
    sub_address_no?: string;
  } | null;
  road_address?: {
    address_name?: string;
    building_name?: string;
    region_3depth_name?: string;
    main_building_no?: string;
    sub_building_no?: string;
  } | null;
}

function mapNominatim(items: NominatimItem[]): PlaceSearchResult[] {
  const results: PlaceSearchResult[] = [];
  for (const item of items) {
    const lat = Number.parseFloat(item.lat ?? "");
    const lng = Number.parseFloat(item.lon ?? "");
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const road =
      item.address?.road ||
      item.address?.pedestrian ||
      item.address?.footway;
    const house = item.address?.house_number;
    const detailed =
      road && house
        ? `${road} ${house}`
        : road || item.address?.suburb || undefined;
    const label =
      item.name?.trim() ||
      detailed ||
      item.display_name?.split(",")[0]?.trim() ||
      "장소";
    const sublabel = item.display_name?.trim();
    results.push({
      id: `osm-${item.place_id ?? `${lat},${lng}`}`,
      label,
      sublabel: sublabel && sublabel !== label ? sublabel : undefined,
      lat,
      lng,
    });
  }
  return results;
}

function mapKakaoKeyword(docs: KakaoKeywordDocument[]): PlaceSearchResult[] {
  const results: PlaceSearchResult[] = [];
  for (const doc of docs) {
    const lat = Number.parseFloat(doc.y ?? "");
    const lng = Number.parseFloat(doc.x ?? "");
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const label = doc.place_name?.trim() || "장소";
    const sublabel =
      doc.road_address_name?.trim() ||
      doc.address_name?.trim() ||
      doc.category_name?.trim();
    results.push({
      id: `kakao-kw-${doc.id ?? `${lat},${lng}`}`,
      label,
      sublabel: sublabel || undefined,
      lat,
      lng,
    });
  }
  return results;
}

function mapKakaoAddress(docs: KakaoAddressDocument[]): PlaceSearchResult[] {
  const results: PlaceSearchResult[] = [];
  for (const doc of docs) {
    const lat = Number.parseFloat(doc.y ?? "");
    const lng = Number.parseFloat(doc.x ?? "");
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const roadName = doc.road_address?.address_name?.trim();
    const building = doc.road_address?.building_name?.trim();
    const lotName = doc.address?.address_name?.trim();
    const label =
      (building ? `${roadName ?? lotName ?? "주소"} (${building})` : null) ||
      roadName ||
      lotName ||
      doc.address_name?.trim() ||
      "주소";
    const sublabel =
      roadName && lotName && roadName !== lotName
        ? `지번 ${lotName}`
        : doc.address_type === "REGION"
          ? "행정구역"
          : building
            ? roadName || lotName
            : undefined;
    results.push({
      id: `kakao-addr-${lat.toFixed(6)},${lng.toFixed(6)}`,
      label,
      sublabel: sublabel && sublabel !== label ? sublabel : undefined,
      lat,
      lng,
    });
  }
  return results;
}

/** Dedupe near-identical coords; keep first (address hits preferred when prepended). */
function mergePlaceResults(
  primary: PlaceSearchResult[],
  secondary: PlaceSearchResult[],
  limit: number,
): PlaceSearchResult[] {
  const out: PlaceSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of [...primary, ...secondary]) {
    const key = `${item.lat.toFixed(5)},${item.lng.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

async function searchNominatim(
  query: string,
  limit: number,
): Promise<PlaceSearchResult[]> {
  const params = new URLSearchParams({
    q: query,
    format: "json",
    addressdetails: "1",
    limit: String(limit),
    countrycodes: "kr",
  });

  const res = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      "Accept-Language": "ko,en",
    },
    next: { revalidate: 0 },
  });

  if (!res.ok) {
    throw new Error(`Nominatim ${res.status}`);
  }

  const data = (await res.json()) as NominatimItem[];
  return mapNominatim(Array.isArray(data) ? data : []);
}

async function searchKakaoKeyword(
  query: string,
  limit: number,
  restKey: string,
): Promise<PlaceSearchResult[]> {
  const params = new URLSearchParams({
    query,
    size: String(limit),
  });

  const res = await fetch(`${KAKAO_KEYWORD_URL}?${params.toString()}`, {
    headers: {
      Accept: "application/json",
      Authorization: `KakaoAK ${restKey}`,
    },
    next: { revalidate: 0 },
  });

  if (!res.ok) {
    throw new Error(`Kakao Local keyword ${res.status}`);
  }

  const data = (await res.json()) as { documents?: KakaoKeywordDocument[] };
  return mapKakaoKeyword(Array.isArray(data.documents) ? data.documents : []);
}

async function searchKakaoAddress(
  query: string,
  limit: number,
  restKey: string,
): Promise<PlaceSearchResult[]> {
  const params = new URLSearchParams({
    query,
    size: String(limit),
  });

  const res = await fetch(`${KAKAO_ADDRESS_URL}?${params.toString()}`, {
    headers: {
      Accept: "application/json",
      Authorization: `KakaoAK ${restKey}`,
    },
    next: { revalidate: 0 },
  });

  if (!res.ok) {
    throw new Error(`Kakao Local address ${res.status}`);
  }

  const data = (await res.json()) as { documents?: KakaoAddressDocument[] };
  return mapKakaoAddress(Array.isArray(data.documents) ? data.documents : []);
}

async function searchKakaoCombined(
  query: string,
  limit: number,
  restKey: string,
): Promise<PlaceSearchResult[]> {
  const [addressSettled, keywordSettled] = await Promise.allSettled([
    searchKakaoAddress(query, limit, restKey),
    searchKakaoKeyword(query, limit, restKey),
  ]);
  const address =
    addressSettled.status === "fulfilled" ? addressSettled.value : [];
  const keyword =
    keywordSettled.status === "fulfilled" ? keywordSettled.value : [];
  if (
    addressSettled.status === "rejected" &&
    keywordSettled.status === "rejected"
  ) {
    throw addressSettled.reason ?? keywordSettled.reason;
  }
  // Prefer address (road/lot) hits, then place-name keyword hits.
  return mergePlaceResults(address, keyword, limit);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    const limit = clampLimit(url.searchParams.get("limit"));

    if (q.length < MIN_QUERY_LEN) {
      return NextResponse.json({ results: [] });
    }
    if (q.length > MAX_QUERY_LEN) {
      return NextResponse.json(
        { error: "검색어가 너무 깁니다.", results: [] },
        { status: 400 },
      );
    }

    const ip = clientIp(request);
    const now = Date.now();
    const last = lastRequestByIp.get(ip) ?? 0;
    if (now - last < RATE_LIMIT_MS) {
      return NextResponse.json(
        {
          error: "요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.",
          results: [],
        },
        { status: 429 },
      );
    }
    lastRequestByIp.set(ip, now);

    // Prefer free Kakao Local REST when a server key is configured; else Nominatim.
    const kakaoRest = process.env.KAKAO_REST_API_KEY?.trim();
    if (kakaoRest) {
      try {
        const results = await searchKakaoCombined(q, limit, kakaoRest);
        return NextResponse.json({ results, source: "kakao" as const });
      } catch (error) {
        console.error(
          "Kakao Local search failed, falling back to Nominatim",
          error,
        );
      }
    }

    const results = await searchNominatim(q, limit);
    return NextResponse.json({ results, source: "nominatim" as const });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "검색에 실패했습니다.", results: [] },
      { status: 502 },
    );
  }
}
