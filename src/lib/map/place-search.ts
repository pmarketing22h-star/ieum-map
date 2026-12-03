import type { PlaceSearchResult } from "./types";

export interface PlaceSearchResponse {
  results: PlaceSearchResult[];
  source?: "nominatim" | "kakao";
  error?: string;
}

const SEARCH_DEBOUNCE_MS = 1000;

/** Nominatim usage policy: debounce client queries ≥1s before hitting the proxy. */
export function getPlaceSearchDebounceMs(): number {
  return SEARCH_DEBOUNCE_MS;
}

export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceSearchResponse> {
  const q = query.trim();
  if (!q) return { results: [] };

  const params = new URLSearchParams({
    q,
    limit: "5",
  });

  const res = await fetch(`/api/geo/search?${params.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!res.ok) {
    let message = "검색에 실패했습니다.";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore parse errors
    }
    return { results: [], error: message };
  }

  const body = (await res.json()) as PlaceSearchResponse;
  return {
    results: Array.isArray(body.results) ? body.results : [],
    source: body.source,
    error: body.error,
  };
}
