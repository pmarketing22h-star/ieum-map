/**
 * Phase 7.6 — capture landing PC/mobile screenshots for the report.
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { chromium } from "playwright";

const outDir =
  "/cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/media/phase76";
mkdirSync(outDir, { recursive: true });

const base = process.env.IEUM_BASE_URL ?? "http://127.0.0.1:3000";

async function shot(
  name: string,
  width: number,
  height: number,
  path: string,
) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  // Let landing rise animations settle a bit.
  await page.waitForTimeout(900);
  const file = join(outDir, name);
  await page.screenshot({ path: file, fullPage: true });
  console.log("wrote", file);
  await browser.close();
}

await shot("01-landing-desktop.png", 1280, 900, "/");
await shot("02-landing-mobile.png", 390, 844, "/");
await shot("03-map-desktop.png", 1280, 900, "/map");
await shot("04-map-mobile.png", 390, 844, "/map");

// Legacy deep-link should land on /map (after client rewrite).
{
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${base}/?event=demo`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const url = page.url();
  console.log("legacy-event-url", url);
  const file = join(outDir, "05-legacy-event-redirect.png");
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file, "final=", url);
  await browser.close();
}

console.log("capture-phase76-landing: ok", dirname(outDir));
