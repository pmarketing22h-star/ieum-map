/**
 * Phase 8.6.1 — two-browser MAP room verify (local next).
 * Concurrent enter → continuous move → bidirectional chat.
 * Asserts Game/Scene create counts stay at 1 after peer traffic.
 */
import { chromium, type Page, type BrowserContext } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.IEUM_BASE_URL ?? "http://127.0.0.1:3010";
const ROOM = process.env.IEUM_ROOM_ID ?? "hongdae-wave";
const OUT_DIR = process.env.IEUM_VERIFY_OUT ?? "/opt/cursor/artifacts";

type Stats = { gameCreates: number; sceneCreates: number };

async function joinAsGuest(page: Page, nick: string) {
  await page.goto(`${BASE}/room/${ROOM}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".join-gate__enter, .phaser-host, .chat-dock", {
    timeout: 30_000,
  });
  if (await page.locator(".join-gate__enter").count()) {
    await page.locator(".join-gate__field input").fill(nick);
    await page.locator(".join-gate__enter").click();
  }
  await page.waitForSelector(".phaser-host canvas, .phaser-host", {
    timeout: 30_000,
  });
  // Wait for Phaser boot logs / canvas
  await page.waitForFunction(
    () => {
      const w = window as Window & {
        __IEUM_PHASER_STATS__?: Stats;
      };
      return (w.__IEUM_PHASER_STATS__?.gameCreates ?? 0) >= 1;
    },
    { timeout: 30_000 },
  );
}

async function readStats(page: Page): Promise<Stats> {
  return page.evaluate(() => {
    const w = window as Window & { __IEUM_PHASER_STATS__?: Stats };
    return w.__IEUM_PHASER_STATS__ ?? { gameCreates: 0, sceneCreates: 0 };
  });
}

async function sampleCanvasLuma(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector(
      ".phaser-host canvas",
    ) as HTMLCanvasElement | null;
    if (!canvas) return -1;
    const w = Math.min(64, canvas.width);
    const h = Math.min(40, canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      // WebGL canvas — sample via drawImage to 2d
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const octx = off.getContext("2d");
      if (!octx) return -1;
      octx.drawImage(canvas, 0, 0, w, h);
      const data = octx.getImageData(0, 0, w, h).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
      }
      return sum / (data.length / 4);
    }
    const data = ctx.getImageData(0, 0, w, h).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
    }
    return sum / (data.length / 4);
  });
}

async function moveWasd(page: Page, steps: number) {
  await page.locator(".phaser-host").click({ force: true });
  for (let i = 0; i < steps; i += 1) {
    const key = i % 2 === 0 ? "KeyD" : "KeyA";
    await page.keyboard.down(key);
    await page.waitForTimeout(120);
    await page.keyboard.up(key);
    await page.waitForTimeout(80);
  }
}

async function sendChat(page: Page, text: string) {
  const input = page.locator(".chat-dock__form input");
  await input.fill(text);
  await page.locator('.chat-dock__form button[type="submit"]').click();
}

async function setupContext(browser: Awaited<ReturnType<typeof chromium.launch>>) {
  const ctx = await browser.newContext({
    viewport: { width: 1100, height: 800 },
  });
  const page = await ctx.newPage();
  page.on("console", (msg) => {
    const t = msg.text();
    if (t.includes("[ieum-phaser]")) {
      console.log(`[console:${msg.type()}] ${t}`);
    }
  });
  return { ctx, page };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  let ctxA: BrowserContext | undefined;
  let ctxB: BrowserContext | undefined;

  try {
    const a = await setupContext(browser);
    const b = await setupContext(browser);
    ctxA = a.ctx;
    ctxB = b.ctx;

    console.log("enter A…");
    await joinAsGuest(a.page, "qa_alpha");
    const afterEnterA = await readStats(a.page);
    console.log("stats A after enter", afterEnterA);

    console.log("enter B…");
    await joinAsGuest(b.page, "qa_bravo");
    await a.page.waitForTimeout(1500);
    const afterJoinB = await readStats(a.page);
    console.log("stats A after B join", afterJoinB);

    const lumaSamples: number[] = [];
    lumaSamples.push(await sampleCanvasLuma(a.page));

    console.log("continuous move B…");
    await moveWasd(b.page, 16);
    await a.page.waitForTimeout(800);
    for (let i = 0; i < 6; i += 1) {
      lumaSamples.push(await sampleCanvasLuma(a.page));
      await a.page.waitForTimeout(100);
    }
    const afterMove = await readStats(a.page);
    console.log("stats A after B move", afterMove);

    console.log("bidirectional chat…");
    await sendChat(a.page, "hello from alpha");
    await sendChat(b.page, "hello from bravo");
    await a.page.waitForTimeout(1200);
    await b.page.waitForTimeout(800);

    const chatA = await a.page.locator(".chat-dock__bubble").count();
    const chatB = await b.page.locator(".chat-dock__bubble").count();
    const afterChatA = await readStats(a.page);
    const afterChatB = await readStats(b.page);
    console.log("stats after chat", { A: afterChatA, B: afterChatB, chatA, chatB });

    lumaSamples.push(await sampleCanvasLuma(a.page));
    await a.page.screenshot({
      path: path.join(OUT_DIR, "phase861-browser-a-room.png"),
      fullPage: false,
    });
    await b.page.screenshot({
      path: path.join(OUT_DIR, "phase861-browser-b-room.png"),
      fullPage: false,
    });

    // WebGL canvases often return 0 via 2d drawImage readback in headless —
    // do not treat that as a black flash. Create-count stability is the signal.
    const readableLuma = lumaSamples.filter((v) => v > 0);
    const blackish = readableLuma.filter((v) => v < 12).length;
    const createsStable =
      afterEnterA.gameCreates === 1 &&
      afterEnterA.sceneCreates === 1 &&
      afterJoinB.gameCreates === 1 &&
      afterJoinB.sceneCreates === 1 &&
      afterMove.gameCreates === 1 &&
      afterMove.sceneCreates === 1 &&
      afterChatA.gameCreates === 1 &&
      afterChatA.sceneCreates === 1 &&
      afterChatB.gameCreates === 1 &&
      afterChatB.sceneCreates === 1;
    const report = {
      ok: createsStable && chatA >= 2 && chatB >= 2 && blackish === 0,
      beforeModel: {
        peerEvents: 12,
        gameCreates: 13,
        sceneCreates: 13,
        source: "scripts/smoke-phaser-lifecycle.mts (old [identity,channel,spawn] deps)",
      },
      afterMeasured: {
        A: afterChatA,
        B: afterChatB,
      },
      checkpoints: {
        afterEnterA,
        afterJoinB,
        afterMove,
        afterChatA,
        afterChatB,
      },
      chatCounts: { chatA, chatB },
      lumaSamples,
      blackishSamples: blackish,
      room: ROOM,
      base: BASE,
      shaHint: "local working tree",
    };

    const reportPath = path.join(OUT_DIR, "phase861-two-browser-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) {
      process.exitCode = 1;
    }
  } finally {
    await ctxA?.close();
    await ctxB?.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
