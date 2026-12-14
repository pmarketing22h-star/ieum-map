/**
 * Phase 10.2–10.3 — room mobile layout geometry at 320/375/390/430 + desktop 1280.
 * Joins guest gate, measures overflow / header / chat input / stage balance.
 */
import { chromium, devices, type Page } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";

const BASE = process.env.VERIFY_BASE_URL ?? "http://127.0.0.1:3010";
const OUT =
  process.env.VERIFY_OUT_DIR ??
  "/cursor/stores/bc-fa7ed586-b54e-4865-aedd-7506cfa9fccd/media/phase102-103-room";

const WIDTHS = [320, 375, 390, 430] as const;

type Metrics = {
  width: number;
  height: number;
  docOverflowX: number;
  roomOverflowX: number;
  headerHeight: number;
  stageHeight: number;
  chatLogHeight: number;
  chatFormVisible: boolean;
  inputFontPx: number;
  leaveLabel: string | null;
  deleteVisible: boolean | null;
  brandHidden: boolean;
  desktopMetaHidden: boolean;
  inlineMetaVisible: boolean;
  phaserCanvas: boolean;
  keyboardSim?: {
    offsetPx: number;
    formBottomInVv: boolean;
    inputVisible: boolean;
  };
};

async function dismissPwa(page: Page) {
  await page.evaluate(() => {
    try {
      localStorage.setItem("ieum.pwa.install.dismissed.v1", "1");
    } catch {
      /* ignore */
    }
    document.querySelector(".ieum-pwa-install")?.remove();
  });
}

async function joinRoom(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("ieum.pwa.install.dismissed.v1", "1");
    } catch {
      /* ignore */
    }
  });
  await page.goto(`${BASE}/room/hongdae-wave`, {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await dismissPwa(page);
  const nick = page.locator(".join-gate__field input");
  if (await nick.isVisible().catch(() => false)) {
    await nick.fill("qa_mobile");
    await dismissPwa(page);
    // Prefer force click — PWA chip can intercept without blocking the handler.
    await page.locator(".join-gate__enter").click({ force: true });
  }
  await page.locator(".room-header__name").waitFor({
    state: "visible",
    timeout: 45000,
  });
  await page.locator(".phaser-host canvas").waitFor({
    state: "attached",
    timeout: 45000,
  });
  // Let Phaser boot
  await page.waitForTimeout(1400);
}

async function measure(page: Page, width: number, height: number): Promise<Metrics> {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(350);
  const header = page.locator(".room-header");
  const stage = page.locator(".room-experience__frame");
  const log = page.locator(".chat-dock__log");
  const form = page.locator(".chat-dock__form");
  const input = page.locator(".chat-dock__form input");
  const brand = page.locator(".room-header__brand");
  const desktopMeta = page.locator(".room-header__meta--desktop");
  const inlineMeta = page.locator(".room-header__meta--inline");
  const leaveShort = page.locator(".room-header__leave .room-header__label-short");
  const leaveFull = page.locator(".room-header__leave .room-header__label-full");
  const canvas = page.locator(".phaser-host canvas");

  const docOverflowX = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  const roomOverflowX = await page.evaluate(() => {
    const room = document.querySelector(".room-experience");
    if (!room) return -1;
    return room.scrollWidth - room.clientWidth;
  });
  const headerBox = await header.boundingBox();
  const stageBox = await stage.boundingBox();
  const logBox = await log.boundingBox();
  const inputFontPx = await input.evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize),
  );
  const brandHidden = !(await brand.isVisible().catch(() => false));
  const desktopMetaHidden = !(await desktopMeta.isVisible().catch(() => false));
  const inlineMetaVisible = await inlineMeta.isVisible().catch(() => false);
  const shortVisible = await leaveShort.isVisible().catch(() => false);
  const leaveLabel = shortVisible
    ? (await leaveShort.textContent())?.trim() ?? null
    : (await leaveFull.textContent())?.trim() ?? null;

  return {
    width,
    height,
    docOverflowX,
    roomOverflowX,
    headerHeight: headerBox?.height ?? 0,
    stageHeight: stageBox?.height ?? 0,
    chatLogHeight: logBox?.height ?? 0,
    chatFormVisible: await form.isVisible(),
    inputFontPx,
    leaveLabel,
    deleteVisible: null,
    brandHidden,
    desktopMetaHidden,
    inlineMetaVisible,
    phaserCanvas: (await canvas.count()) > 0,
  };
}

async function simulateKeyboard(page: Page): Promise<Metrics["keyboardSim"]> {
  await page.evaluate(() => {
    document.documentElement.style.setProperty(
      "--ieum-vv-keyboard-offset",
      "280px",
    );
  });
  await page.waitForTimeout(200);
  const formBox = await page.locator(".chat-dock__form").boundingBox();
  const vp = page.viewportSize();
  const vvH = (vp?.height ?? 844) - 280;
  const formBottomInVv = formBox ? formBox.y + formBox.height <= vvH + 2 : false;
  const inputVisible = await page.locator(".chat-dock__form input").isVisible();
  return { offsetPx: 280, formBottomInVv, inputVisible };
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const results: Metrics[] = [];

  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
      userAgent: devices["iPhone 12"].userAgent,
    });
    const page = await context.newPage();
    await joinRoom(page);
    const m = await measure(page, width, 844);
    m.keyboardSim = await simulateKeyboard(page);
    await page.screenshot({
      path: path.join(OUT, `room-${width}.png`),
      fullPage: false,
    });
    // Restore offset for cleanliness
    await page.evaluate(() =>
      document.documentElement.style.removeProperty("--ieum-vv-keyboard-offset"),
    );
    results.push(m);
    await context.close();
  }

  // Desktop control — compact mobile chrome must NOT apply
  {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    await joinRoom(page);
    const desktop = {
      brandVisible: await page.locator(".room-header__brand").isVisible(),
      inlineHidden: !(await page
        .locator(".room-header__meta--inline")
        .isVisible()
        .catch(() => false)),
      fullLabelVisible: await page
        .locator(".room-header__label-full")
        .first()
        .isVisible(),
      shortLabelHidden: !(await page
        .locator(".room-header__label-short")
        .first()
        .isVisible()
        .catch(() => false)),
      inputFontPx: await page
        .locator(".chat-dock__form input")
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
      docOverflowX: await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    };
    await page.screenshot({
      path: path.join(OUT, "room-desktop-1280.png"),
      fullPage: false,
    });
    await fs.writeFile(
      path.join(OUT, "desktop-control.json"),
      JSON.stringify(desktop, null, 2),
    );
    await context.close();
  }

  // Touch walk: dispatch touch on canvas, assert player moves over time (best-effort)
  let touchWalk: Record<string, unknown> = { ok: false };
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await joinRoom(page);
    const canvasBox = await page.locator(".phaser-host canvas").boundingBox();
    if (!canvasBox) {
      touchWalk = { ok: false, reason: "no-canvas-box" };
    } else {
      const readPose = async () =>
        page.locator(".phaser-host").evaluate((host) => {
          const game = (
            host as unknown as {
              __ieumPhaserGame?: {
                scene: {
                  getScene: (key: string) => {
                    getDebugPose?: () => {
                      x: number;
                      y: number;
                      walkTarget: unknown;
                    };
                  } | null;
                };
              };
            }
          ).__ieumPhaserGame;
          if (!game) return null;
          const scene = game.scene.getScene("PixelRoomScene");
          return scene?.getDebugPose?.() ?? null;
        });
      const before = await readPose();
      const tapX = canvasBox.x + canvasBox.width * 0.78;
      const tapY = canvasBox.y + canvasBox.height * 0.58;
      await page.touchscreen.tap(tapX, tapY);
      await page.waitForTimeout(150);
      await page.mouse.click(tapX, tapY);
      await page.waitForTimeout(400);
      const mid = await readPose();
      await page.waitForTimeout(900);
      const after = await readPose();
      const moved =
        Boolean(before && after) &&
        (Math.hypot(
          (after as { x: number }).x - (before as { x: number }).x,
          (after as { y: number }).y - (before as { y: number }).y,
        ) > 2 ||
          Boolean(mid && (mid as { walkTarget: unknown }).walkTarget));
      touchWalk = {
        ok: moved,
        tapped: { tapX, tapY },
        before,
        mid,
        after,
        note: "pose delta via __ieumPhaserGame (WebGL toDataURL unreliable)",
      };
    }
    await page.screenshot({
      path: path.join(OUT, "room-touch-walk-390.png"),
      fullPage: false,
    });
    await context.close();
  }

  const summary = {
    ok:
      results.every(
        (r) =>
          r.docOverflowX <= 1 &&
          r.roomOverflowX <= 1 &&
          r.inputFontPx >= 16 &&
          r.chatFormVisible &&
          r.brandHidden &&
          r.inlineMetaVisible &&
          r.phaserCanvas,
      ) && Boolean((touchWalk as { ok?: boolean }).ok),
    results,
    touchWalk,
  };

  await fs.writeFile(
    path.join(OUT, "verify-metrics.json"),
    JSON.stringify(summary, null, 2),
  );
  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
  if (!summary.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
