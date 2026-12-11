/**
 * Phase 3 A/B via real hub presence (SSE) while a map viewer watches markers.
 * Does not use mock occupantCount.
 */
import { chromium } from "playwright";

const BASE = process.env.IEUM_BASE_URL ?? "http://127.0.0.1:3010";
const ROOM_ID = "hongdae-wave"; // sample room id

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const results: Record<string, string> = {};

  const map = await browser.newPage();
  await map.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await map.waitForSelector(".map-legend", { timeout: 60_000 });
  await map.waitForTimeout(1500);

  const before = await map.locator(".ieum-marker.is-active").count();
  results["before"] = before === 0 ? "PASS 0 active" : `FAIL before=${before}`;

  // Simulate occupant enter via room presence SSE (same as real enter on SSE path).
  const occ = await browser.newPage();
  // EventSource is browser-only; use page to open SSE + keep alive.
  await occ.goto(BASE, { waitUntil: "domcontentloaded" });
  await occ.evaluate(
    async ({ base, roomId }) => {
      const params = new URLSearchParams({
        sessionId: "p3-smoke-session",
        nickname: "P3",
        avatarId: "mint",
        x: "100",
        y: "100",
        facing: "1",
      });
      // @ts-expect-error window bind
      window.__p3es = new EventSource(
        `${base}/api/rooms/${encodeURIComponent(roomId)}/presence?${params}`,
      );
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("sse timeout")), 8000);
        // @ts-expect-error window bind
        window.__p3es.onmessage = () => {
          clearTimeout(t);
          resolve();
        };
        // @ts-expect-error window bind
        window.__p3es.onerror = () => {
          /* EventSource retries; first open may error briefly */
        };
      });
    },
    { base: BASE, roomId: ROOM_ID },
  );

  let saw = false;
  for (let i = 0; i < 15; i++) {
    await map.waitForTimeout(700);
    const n = await map.locator(".ieum-marker.is-active").count();
    if (n >= 1) {
      saw = true;
      break;
    }
  }
  const badge = await map.locator(".ieum-marker.is-active .ieum-marker__badge").count();
  results["A-glow"] = saw ? "PASS is-active after real presence" : "FAIL no glow";
  results["A-badge"] = saw && badge >= 1 ? "PASS badge" : saw ? "FAIL no badge" : "SKIP";

  await map.screenshot({ path: "/tmp/ieum-phase3-active.png" });

  // B: leave — close EventSource + POST leave
  await occ.evaluate(async ({ base, roomId }) => {
    // @ts-expect-error window bind
    window.__p3es?.close();
    await fetch(`${base}/api/rooms/${encodeURIComponent(roomId)}/presence`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave", sessionId: "p3-smoke-session" }),
    });
  }, { base: BASE, roomId: ROOM_ID });

  let cleared = false;
  for (let i = 0; i < 15; i++) {
    await map.waitForTimeout(700);
    const n = await map.locator(".ieum-marker.is-active").count();
    if (n === 0) {
      cleared = true;
      break;
    }
  }
  results["B-clear"] = cleared ? "PASS cleared after leave" : "FAIL stuck active";

  // D again
  const previewClick = await map.locator(".ieum-marker").first();
  await previewClick.click({ force: true });
  await map.waitForTimeout(500);
  const afterPreview = await map.locator(".ieum-marker.is-active").count();
  results["D-preview"] =
    afterPreview === 0 ? "PASS preview ≠ active" : `FAIL ${afterPreview}`;

  results["legend"] =
    (await map.locator(".map-legend__swatch--active").count()) >= 1
      ? "PASS"
      : "FAIL";
  results["maplibre"] =
    (await map.locator(".maplibregl-canvas, .maplibregl-map").count()) >= 1
      ? "PASS"
      : "FAIL";

  await browser.close();
  console.log(JSON.stringify(results, null, 2));
  const failed = Object.values(results).some((v) => v.startsWith("FAIL"));
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
