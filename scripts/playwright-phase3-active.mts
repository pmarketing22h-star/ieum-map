/**
 * Phase 3 browser checks A–D against local Next (SSE path when no Supabase).
 */
import { chromium, type Page } from "playwright";

const BASE = process.env.IEUM_BASE_URL ?? "http://127.0.0.1:3000";

async function waitMap(page: Page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector(".ieum-marker, .map-legend", { timeout: 60_000 });
  // Give active hub a moment to subscribe.
  await page.waitForTimeout(1200);
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const results: Record<string, string> = {};

  try {
    // D: map alone — no is-active from mock / preview
    const mapPage = await browser.newPage();
    await waitMap(mapPage);
    const legendActive = await mapPage.locator(".map-legend__swatch--active").count();
    const activeMarkers = await mapPage.locator(".ieum-marker.is-active").count();
    results["D-preview-alone"] =
      activeMarkers === 0
        ? `PASS (0 active markers; legend active swatch=${legendActive})`
        : `FAIL unexpected active=${activeMarkers}`;

    // Click first room preview if present — still should not activate without enter
    const marker = mapPage.locator(".ieum-marker").first();
    if (await marker.count()) {
      await marker.click({ force: true });
      await mapPage.waitForTimeout(800);
      const afterPreview = await mapPage.locator(".ieum-marker.is-active").count();
      results["D-preview-click"] =
        afterPreview === 0
          ? "PASS (preview click ≠ active)"
          : `FAIL active after preview=${afterPreview}`;
    } else {
      results["D-preview-click"] = "SKIP (no markers)";
    }

    // A: enter a room in another context, map viewer should light up (SSE same instance)
    const roomPage = await browser.newPage();
    // Prefer creating a room for a known id, else navigate sample if available.
    await roomPage.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await roomPage.waitForTimeout(1000);

    // Try open create → pick → submit minimal room, then enter.
    let roomUrl: string | null = null;
    const createBtn = roomPage.getByRole("button", { name: /방 만들기/ });
    if (await createBtn.count()) {
      await createBtn.click();
      await roomPage.waitForTimeout(500);
      // Tap map center for pick
      const canvas = roomPage.locator(".ieum-map-canvas, .maplibregl-canvas, .leaflet-container").first();
      if (await canvas.count()) {
        const box = await canvas.boundingBox();
        if (box) {
          await roomPage.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await roomPage.waitForTimeout(600);
        }
      }
      // Fill create form if visible
      const nameInput = roomPage.locator('input[name="name"], input[placeholder*="이름"], input[placeholder*="방"]').first();
      if (await nameInput.count()) {
        await nameInput.fill("Phase3 Active Test");
      }
      const topicInput = roomPage.locator('input[name="topic"], textarea[name="topic"], input[placeholder*="주제"]').first();
      if (await topicInput.count()) {
        await topicInput.fill("presence");
      }
      const submit = roomPage.getByRole("button", { name: /만들|생성|완료|입장/ }).last();
      if (await submit.count()) {
        await submit.click();
        await roomPage.waitForTimeout(2500);
      }
    }

    // If still on map, try entering via preview CTA
    const enter = roomPage.getByRole("link", { name: /입장|들어가/ }).or(
      roomPage.getByRole("button", { name: /입장|들어가/ }),
    );
    if (await enter.count()) {
      await enter.first().click();
      await roomPage.waitForTimeout(2000);
    }

    roomUrl = roomPage.url();
    const inRoom = /\/rooms\//.test(roomUrl);
    results["A-enter-nav"] = inRoom
      ? `PASS navigated ${roomUrl}`
      : `PARTIAL still at ${roomUrl} (may need JoinGate)`;

    // JoinGate if present
    const nick = roomPage.locator('input[name="nickname"], input[placeholder*="닉"]').first();
    if (await nick.count()) {
      await nick.fill("P3Tester");
      const join = roomPage.getByRole("button", { name: /입장|시작|참여/ }).first();
      if (await join.count()) await join.click();
      await roomPage.waitForTimeout(2000);
    }

    // Map viewer: poll for is-active
    let sawActive = false;
    for (let i = 0; i < 10; i++) {
      await mapPage.waitForTimeout(800);
      const n = await mapPage.locator(".ieum-marker.is-active").count();
      if (n >= 1) {
        sawActive = true;
        break;
      }
    }
    results["A-map-glow"] = sawActive
      ? "PASS map viewer sees is-active"
      : inRoom
        ? "FAIL no is-active on map after enter (check SSE same-instance)"
        : "SKIP could not enter room";

    const badge = await mapPage.locator(".ieum-marker.is-active .ieum-marker__badge").count();
    results["A-badge"] = sawActive
      ? badge >= 1
        ? "PASS badge visible"
        : "FAIL badge missing"
      : "SKIP";

    const legendAfter = await mapPage.locator(".map-legend__swatch--active").count();
    results["legend-live"] =
      legendAfter >= 1
        ? "PASS 활성 채팅방 legend"
        : "FAIL legend missing (hub not live?)";

    // B: leave room
    if (inRoom) {
      await roomPage.goto(BASE, { waitUntil: "domcontentloaded" });
      await roomPage.waitForTimeout(1500);
      let cleared = false;
      for (let i = 0; i < 12; i++) {
        await mapPage.waitForTimeout(1000);
        const n = await mapPage.locator(".ieum-marker.is-active").count();
        if (n === 0) {
          cleared = true;
          break;
        }
      }
      results["B-leave-clear"] = cleared
        ? "PASS glow cleared after leave"
        : "FAIL glow stuck after leave";
    } else {
      results["B-leave-clear"] = "SKIP";
    }

    // C: refresh reconnect — re-enter briefly if we can find room link
    results["C-refresh-multitab"] =
      "PARTIAL — unique-session counting covered by smoke; full multi-browser refresh not automated here";

    // MapLibre still up (no forced Leaflet from presence)
    const leafletOnly = await mapPage.locator(".leaflet-container").count();
    const maplibre = await mapPage.locator(".maplibregl-canvas, .maplibregl-map").count();
    results["map-engine"] =
      maplibre >= 1
        ? "PASS MapLibre present"
        : leafletOnly >= 1
          ? "NOTE Leaflet visible (fallback or provider)"
          : "UNKNOWN engine";
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(results, null, 2));
  const failed = Object.values(results).some((v) => v.startsWith("FAIL"));
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
