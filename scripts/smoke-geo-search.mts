import assert from "assert";

async function main() {
  const { geoErrorMessage, isGeolocationAvailable } = await import(
    "../src/lib/map/geolocation"
  );
  const { getPlaceSearchDebounceMs } = await import(
    "../src/lib/map/place-search"
  );

  assert.strictEqual(getPlaceSearchDebounceMs() >= 1000, true, "debounce ≥1s");
  assert.match(geoErrorMessage("permission_denied"), /권한/);
  assert.match(geoErrorMessage("unsupported"), /위치 기능/);
  // Node has no secure browser geolocation.
  assert.strictEqual(isGeolocationAvailable(), false);

  const { GET } = await import("../src/app/api/geo/search/route");

  const empty = await GET(
    new Request("http://localhost/api/geo/search?q="),
  );
  assert.strictEqual(empty.status, 200);
  const emptyBody = (await empty.json()) as { results: unknown[] };
  assert.deepStrictEqual(emptyBody.results, []);

  const tooLong = "가".repeat(121);
  const bad = await GET(
    new Request(
      `http://localhost/api/geo/search?q=${encodeURIComponent(tooLong)}`,
    ),
  );
  assert.strictEqual(bad.status, 400);

  // Live Nominatim/Kakao via proxy (policy: identifying UA is set server-side).
  const ok = await GET(
    new Request("http://localhost/api/geo/search?q=서울역&limit=3"),
  );
  assert.ok([200, 429, 502].includes(ok.status), `unexpected ${ok.status}`);
  const body = (await ok.json()) as {
    results?: { lat: number; lng: number; label: string; sublabel?: string }[];
    source?: string;
    error?: string;
  };

  if (ok.status === 200) {
    assert.ok(Array.isArray(body.results));
    assert.ok((body.results?.length ?? 0) > 0, "expected Seoul Station hits");
    assert.ok(
      body.source === "nominatim" || body.source === "kakao",
      "source tag",
    );
    const first = body.results![0];
    assert.ok(Number.isFinite(first.lat) && Number.isFinite(first.lng));
    assert.ok(typeof first.label === "string" && first.label.length > 0);
  } else {
    console.warn("SEARCH_SOFT_FAIL", ok.status, body.error ?? body);
  }

  // Immediate second call from same IP should rate-limit.
  const limited = await GET(
    new Request("http://localhost/api/geo/search?q=광화문"),
  );
  assert.strictEqual(limited.status, 429);

  // Phase 9.1.2 — detailed road-ish query still returns finite coords when live.
  await new Promise((r) => setTimeout(r, 1200));
  const addr = await GET(
    new Request(
      `http://localhost/api/geo/search?q=${encodeURIComponent("서울특별시 중구 세종대로 110")}&limit=3`,
    ),
  );
  assert.ok([200, 429, 502].includes(addr.status), `addr ${addr.status}`);
  if (addr.status === 200) {
    const addrBody = (await addr.json()) as {
      results?: { lat: number; lng: number; label: string }[];
    };
    assert.ok(Array.isArray(addrBody.results));
    if ((addrBody.results?.length ?? 0) > 0) {
      const hit = addrBody.results![0];
      assert.ok(Number.isFinite(hit.lat) && Number.isFinite(hit.lng));
      // Seoul City Hall / Sejong-daero neighborhood roughly.
      assert.ok(hit.lat > 37.4 && hit.lat < 37.7, `lat ${hit.lat}`);
      assert.ok(hit.lng > 126.8 && hit.lng < 127.2, `lng ${hit.lng}`);
    } else {
      console.warn("ADDR_SOFT_EMPTY detailed road query returned 0 hits");
    }
  } else {
    console.warn("ADDR_SOFT_FAIL", addr.status);
  }

  console.log("SMOKE_OK geo helpers + /api/geo/search");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
