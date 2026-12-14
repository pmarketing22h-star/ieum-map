/**
 * Capture Phase 6.3 FOR YOU visual mock screenshots into the Project media folder.
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mock = join(root, "public/dev/phase63-for-you-mock.html");
const outDir =
  "/cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/media/phase63";

mkdirSync(outDir, { recursive: true });

const shots: { panel: string; file: string; width: number; height: number }[] = [
  { panel: "member", file: "01-desktop-member.png", width: 1280, height: 900 },
  { panel: "mobile", file: "02-mobile-member.png", width: 390, height: 844 },
  { panel: "empty", file: "03-empty-state.png", width: 1280, height: 800 },
  { panel: "guest", file: "04-guest-cta.png", width: 1280, height: 720 },
];

const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/local/bin/google-chrome",
  headless: true,
});

try {
  for (const shot of shots) {
    const page = await browser.newPage({
      viewport: { width: shot.width, height: shot.height },
      deviceScaleFactor: 2,
    });
    const url = `file://${mock}?panel=${shot.panel}`;
    await page.goto(url, { waitUntil: "networkidle" });
    // Hide toolbar for clean QA frames
    await page.addStyleTag({
      content: ".toolbar { display: none !important; }",
    });
    await page.screenshot({
      path: join(outDir, shot.file),
      fullPage: true,
    });
    await page.close();
    console.log("wrote", shot.file);
  }
} finally {
  await browser.close();
}

console.log("capture-phase63-for-you: ok →", outDir);
