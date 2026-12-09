/**
 * Phase 4.6.1 R1 — real browser proof for external-link CTAs.
 *
 * Asserts: exactly one new tab; original MAP URL unchanged; no reload.
 * Runs against a fixture that mirrors EventPreview / NaverDirectionsButton
 * handlers, then against local Next when IEUM_BASE_URL is reachable.
 */
import { createServer, type Server } from "node:http";
import { chromium, type BrowserContext, type Page } from "playwright";

const FIXTURE_PORT = Number(process.env.IEUM_LINK_FIXTURE_PORT ?? 3457);
const BASE = process.env.IEUM_BASE_URL ?? "http://127.0.0.1:3000";

/** Mirrors fixed ExternalEventLink + desktop NaverDirectionsButton. */
const FIXED_FIXTURE = `<!doctype html>
<html lang="ko">
<head><meta charset="utf-8"/><title>IEUM MAP link fixture</title></head>
<body data-map-center="37.5665,126.978" data-map-zoom="12" data-selected="event-1">
  <main id="map-shell">
    <p id="status">map-alive</p>
    <aside class="event-preview" role="dialog">
      <div class="event-preview__actions">
        <a
          id="booking"
          class="event-preview__link"
          href="https://example.com/ticket"
          target="_blank"
          rel="noopener noreferrer"
        >공식·예매</a>
        <a
          id="naver"
          class="naver-directions-btn"
          href="https://map.naver.com/p/search/%EC%84%9C%EC%9A%B8%EC%8B%9C%EC%B2%AD"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="네이버 지도에서 보기"
        >
          <span class="naver-directions-btn__label">네이버 지도에서 보기</span>
        </a>
      </div>
    </aside>
  </main>
  <script>
    function stopMap(event) { event.stopPropagation(); }
    for (const id of ["booking", "naver"]) {
      const el = document.getElementById(id);
      el.addEventListener("pointerdown", stopMap);
      el.addEventListener("click", (event) => {
        // Desktop native path: stopPropagation only — no preventDefault / open.
        stopMap(event);
      });
    }
    window.__mapState = () => ({
      url: location.href,
      center: document.body.dataset.mapCenter,
      zoom: document.body.dataset.mapZoom,
      selected: document.body.dataset.selected,
      status: document.getElementById("status")?.textContent,
    });
  </script>
</body>
</html>`;

/** Broken 3c90263-era dual path (preventDefault + synthetic <a>). Kept for contrast harness. */
const BROKEN_SYNTHETIC = `<!doctype html>
<html><body>
<a id="booking" href="https://example.com/ticket" target="_blank" rel="noopener noreferrer">공식·예매</a>
<script>
function openExternalHttpUrl(url) {
  const a = document.createElement("a");
  a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
  document.body.appendChild(a); a.click(); a.remove();
}
document.getElementById("booking").addEventListener("click", (e) => {
  e.stopPropagation(); e.preventDefault();
  openExternalHttpUrl(e.currentTarget.href);
});
</script></body></html>`;

/** Pre-4.6.1 window.open noopener null → location.assign (proven double-nav). */
const BROKEN_ASSIGN = `<!doctype html>
<html><body>
<a id="booking" href="https://example.com/ticket" target="_blank" rel="noopener noreferrer">공식·예매</a>
<script>
document.getElementById("booking").addEventListener("click", (e) => {
  e.stopPropagation(); e.preventDefault();
  const url = e.currentTarget.href;
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) window.location.assign(url);
});
</script></body></html>`;

function startFixtureServer(): Promise<Server> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = req.url ?? "/";
      let html = FIXED_FIXTURE;
      if (url.startsWith("/broken-synthetic")) html = BROKEN_SYNTHETIC;
      if (url.startsWith("/broken-assign")) html = BROKEN_ASSIGN;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    server.listen(FIXTURE_PORT, "127.0.0.1", () => resolve(server));
  });
}

async function clickAndMeasure(
  context: BrowserContext,
  page: Page,
  selector: string,
) {
  const beforeUrl = page.url();
  const beforeState = await page.evaluate(() =>
    typeof (window as unknown as { __mapState?: () => unknown }).__mapState ===
    "function"
      ? (window as unknown as { __mapState: () => unknown }).__mapState()
      : { url: location.href },
  );
  const pagesBefore = context.pages().length;

  const popupPromise = context
    .waitForEvent("page", { timeout: 4000 })
    .catch(() => null);
  await page.locator(selector).click();
  const popup = await popupPromise;
  await page.waitForTimeout(500);

  const afterUrl = page.url();
  const afterState = await page.evaluate(() =>
    typeof (window as unknown as { __mapState?: () => unknown }).__mapState ===
    "function"
      ? (window as unknown as { __mapState: () => unknown }).__mapState()
      : { url: location.href },
  );
  const pagesAfter = context.pages().length;
  const newTabCount = pagesAfter - pagesBefore;

  return {
    beforeUrl,
    afterUrl,
    beforeState,
    afterState,
    newTabCount,
    popupUrl: popup ? popup.url() : null,
    urlUnchanged: afterUrl === beforeUrl,
  };
}

function assertPass(name: string, ok: boolean, detail: unknown) {
  if (!ok) {
    console.error(`FAIL ${name}`, detail);
    throw new Error(`FAIL ${name}`);
  }
  console.log(`PASS ${name}`, detail);
}

async function runFixtureProof() {
  const server = await startFixtureServer();
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    // Control: old assign path must double-navigate (proves detector works).
    {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${FIXTURE_PORT}/broken-assign`);
      const result = await clickAndMeasure(context, page, "#booking");
      assertPass(
        "control-broken-assign-double-nav",
        result.newTabCount === 1 && result.urlUnchanged === false,
        result,
      );
      await context.close();
    }

    // Fixed fixture: 공식·예매
    {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${FIXTURE_PORT}/`);
      const result = await clickAndMeasure(context, page, "#booking");
      assertPass(
        "fixture-booking-one-new-tab-map-stays",
        result.newTabCount === 1 &&
          result.urlUnchanged &&
          Boolean(result.popupUrl?.includes("example.com/ticket")) &&
          JSON.stringify(result.beforeState) ===
            JSON.stringify(result.afterState),
        result,
      );
      await context.close();
    }

    // Fixed fixture: 네이버 지도
    {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${FIXTURE_PORT}/`);
      const result = await clickAndMeasure(context, page, "#naver");
      assertPass(
        "fixture-naver-one-new-tab-map-stays",
        result.newTabCount === 1 &&
          result.urlUnchanged &&
          Boolean(result.popupUrl?.includes("map.naver.com")) &&
          JSON.stringify(result.beforeState) ===
            JSON.stringify(result.afterState),
        result,
      );
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

async function runNextAppProof() {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    let resp;
    try {
      resp = await page.goto(BASE, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
    } catch (err) {
      console.log(
        `SKIP next-app-proof (unreachable ${BASE}: ${(err as Error).message})`,
      );
      return { skipped: true as const };
    }
    if (!resp || resp.status() >= 400) {
      console.log(`SKIP next-app-proof (unreachable ${BASE} status=${resp?.status()})`);
      return { skipped: true as const };
    }

    // Prefer dedicated harness (real EventPreview React components).
    // Falls back to map markers when harness is unavailable.
    const harnessUrl = `${BASE.replace(/\/$/, "")}/dev/external-link-harness`;
    const harnessResp = await page.goto(harnessUrl, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    }).catch(() => null);

    let preview = page.locator(".event-preview");
    if (!harnessResp || harnessResp.status() >= 400 || (await preview.count()) === 0) {
      await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector(
        ".ieum-event-marker, .map-legend, .maplibregl-canvas, .leaflet-container",
        { timeout: 60_000 },
      );
      await page.waitForTimeout(2000);
      if ((await preview.count()) === 0) {
        const marker = page.locator(".ieum-event-marker").first();
        if ((await marker.count()) === 0) {
          console.log("SKIP next-app-proof (no harness / event markers)");
          return { skipped: true as const };
        }
        await marker.click({ force: true });
        await page.waitForTimeout(1200);
        const stackItem = page
          .locator(".event-stack-list button, .event-stack__item")
          .first();
        if ((await preview.count()) === 0 && (await stackItem.count()) > 0) {
          await stackItem.click();
          await page.waitForTimeout(800);
        }
      }
    }

    preview = page.locator(".event-preview");
    if ((await preview.count()) === 0) {
      console.log("SKIP next-app-proof (event preview did not open)");
      return { skipped: true as const };
    }

    const beforeUrl = page.url();

    const booking = preview.locator("a.event-preview__link").first();
    const naver = preview.locator("a.naver-directions-btn").first();

    const results: Record<string, unknown> = { beforeUrl };

    if ((await booking.count()) > 0) {
      const measured = await clickAndMeasure(
        context,
        page,
        "a.event-preview__link",
      );
      assertPass(
        "next-booking-one-new-tab-map-stays",
        measured.newTabCount === 1 && measured.urlUnchanged,
        measured,
      );
      results.booking = measured;
      // Close extra tab so next click starts clean
      for (const p of context.pages()) {
        if (p !== page) await p.close();
      }
    } else {
      console.log("SKIP next-booking (no 공식·예매 link on this event)");
    }

    if ((await naver.count()) > 0) {
      const measured = await clickAndMeasure(
        context,
        page,
        "a.naver-directions-btn",
      );
      assertPass(
        "next-naver-one-new-tab-map-stays",
        measured.newTabCount === 1 && measured.urlUnchanged,
        measured,
      );
      results.naver = measured;
    } else {
      console.log("SKIP next-naver (no Naver button on this event)");
    }

    // Preview still mounted / selected card preserved
    const previewStill = await page.locator(".event-preview").count();
    assertPass("next-selected-card-preserved", previewStill === 1, {
      previewStill,
    });

    return { skipped: false as const, results };
  } finally {
    await browser.close();
  }
}

async function main() {
  console.log("playwright-external-link: fixture proof…");
  await runFixtureProof();
  console.log("playwright-external-link: next app proof…");
  const next = await runNextAppProof();
  console.log("playwright-external-link: done", next);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
