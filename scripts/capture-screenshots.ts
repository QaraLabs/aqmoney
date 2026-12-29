// Captures the demo screenshots used on the landing page, in the README, and in design/screens/.
// Boots `vp -C apps/web preview` against the built web app (or uses BASE_URL when provided) and
// drives headless Chromium through `/demo` in English and Russian, dark and light themes.
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

import { chromium } from "playwright-core";
import type { Locator, Page } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const LANDING_DIR = path.join(ROOT, "apps/web/public/landing");
const DESIGN_DIR = path.join(ROOT, "design/screens");

const LOCALES = ["en", "ru"] as const;
const THEMES = ["dark", "light"] as const;
const PORT = Number(process.env.SCREENSHOTS_PORT ?? 4189);
// Demo transaction #22 (Magnum, 5 320 KZT, with a fiscal receipt) in apps/web/src/shared/api/zenmoney/fixture.ts.
const RECEIPT_TX_ID = "60000000-0000-4000-8000-000000000022";

// The page's cards, top to bottom. Net worth: net worth, income and expenses, savings, what
// changed. Breakdown: the summary, the categories, what changed.
const NET_WORTH_CARDS = { worth: 0, savings: 2, changes: 3 };
const BREAKDOWN_CARDS = { categories: 1, changes: 2 };

function previousMonth(now = new Date()): string {
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
}

function hasCommand(cmd: string): boolean {
  try {
    execFileSync("which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const useCwebp = hasCommand("cwebp");

function toWebp(pngPath: string, webpPath: string, width?: number, height?: number) {
  if (useCwebp) {
    const args = ["-quiet", "-q", "90"];
    if (width && height) {
      args.push("-resize", String(width), String(height));
    }
    args.push(pngPath, "-o", webpPath);
    execFileSync("cwebp", args);
    return;
  }
  const args = ["-y", "-loglevel", "error", "-i", pngPath];
  if (width && height) {
    args.push("-vf", `scale=${width}:${height}:flags=lanczos`);
  }
  args.push("-c:v", "libwebp", "-quality", "90", webpPath);
  execFileSync("ffmpeg", args);
}

async function startPreviewServer(): Promise<{ url: string; stop: () => void }> {
  if (process.env.BASE_URL) {
    return { url: process.env.BASE_URL.replace(/\/$/, ""), stop: () => {} };
  }
  const url = `http://127.0.0.1:${PORT}`;
  const child = spawn(
    "vp",
    ["-C", "apps/web", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], detached: true },
  );
  let logs = "";
  child.stdout.on("data", (chunk) => {
    logs += chunk;
  });
  child.stderr.on("data", (chunk) => {
    logs += chunk;
  });

  const stop = () => {
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        child.kill("SIGTERM");
      }
    }
  };

  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${url}/api/oauth-client`);
      if (res.ok) {
        return { url, stop };
      }
    } catch {
      // Waiting for preview server to bind.
    }
    await setTimeout(250);
  }
  stop();
  throw new Error(`Preview server did not start on ${url}:\n${logs}`);
}

const HIDE_DEMO_BANNER_CSS = `
  [data-slot="app-shell"] [role="note"] { display: none !important; }
`;

const HIDE_CHROME_CSS = `
  [data-slot="app-shell"] > :first-child,
  [data-slot="floating-actions"],
  [data-slot="app-shell"] aside { display: none !important; }
`;

const BLEND_CARD_CSS = `
  :root, .dark { --surface: var(--background); }
`;

async function settle(page: Page, extraMs = 450) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () => document.querySelectorAll('[aria-busy="true"]').length === 0,
    undefined,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(extraMs);
}

// The space kept around a section, which draws no padding of its own.
const MARGIN = 16;

// Clips a section with its margin, `width` x `height` CSS px from its top left corner. The page must
// lay the section out at exactly that width: a layout change fails here instead of publishing a
// stretched or cut screenshot.
async function clipLocator(
  page: Page,
  locator: Locator,
  targetPng: string,
  { width, height }: { width: number; height: number },
) {
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("Target locator has no bounding box");
  }
  if (Math.abs(box.width + MARGIN * 2 - width) > 1) {
    throw new Error(
      `${path.basename(targetPng)}: ${box.width}px wide, not ${width - MARGIN * 2}px`,
    );
  }
  await page.screenshot({
    path: targetPng,
    clip: { x: box.x - MARGIN, y: box.y - MARGIN, width, height },
  });
}

async function openContext(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  baseUrl: string,
  {
    locale,
    theme,
    viewport,
  }: {
    locale: (typeof LOCALES)[number];
    theme: (typeof THEMES)[number];
    viewport: { width: number; height: number };
  },
) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    locale: locale === "ru" ? "ru-RU" : "en-US",
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  const origin = new URL(baseUrl);
  await context.addCookies([
    {
      name: "PARAGLIDE_LOCALE",
      value: locale,
      domain: origin.hostname,
      path: "/",
    },
  ]);
  await context.addInitScript((chosenTheme: string) => {
    localStorage.setItem("qaramoney-theme", chosenTheme);
    // Keep screenshots deterministic without the optional "collapse" state or hidden groups.
    localStorage.removeItem("qaramoney-panel-collapsed");
    localStorage.removeItem("qaramoney-hidden-groups");
    localStorage.removeItem("qaramoney-panel-everywhere");
  }, theme);
  const page = await context.newPage();
  await page.addStyleTag({ content: HIDE_DEMO_BANNER_CSS }).catch(() => {});
  return { context, page };
}

async function openDemo(page: Page, baseUrl: string, redirect: string) {
  await page.goto(`${baseUrl}/demo?redirect=${encodeURIComponent(redirect)}`, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  await page.waitForSelector('[data-slot="app-shell"]', { timeout: 20_000 });
  await page.addStyleTag({ content: HIDE_DEMO_BANNER_CSS });
  await settle(page, 600);
}

async function gotoRoute(page: Page, baseUrl: string, routePath: string) {
  await page.goto(`${baseUrl}${routePath}`, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  await page.waitForSelector('[data-slot="app-shell"]', { timeout: 20_000 });
  await page.addStyleTag({ content: HIDE_DEMO_BANNER_CSS });
  await settle(page, 600);
}

async function captureLocaleTheme(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  baseUrl: string,
  tmpDir: string,
  locale: (typeof LOCALES)[number],
  theme: (typeof THEMES)[number],
  month: string,
) {
  const outDir = path.join(LANDING_DIR, locale);
  await mkdir(outDir, { recursive: true });
  const shot = (name: string) => path.join(outDir, `${name}-${theme}.webp`);
  const tmp = (name: string) => path.join(tmpDir, `${locale}-${theme}-${name}.png`);
  const saveDesign = locale === "en" && theme === "dark";

  // 1. Desktop full screens + editor + savings/net worth/breakdown card shots
  {
    const { context, page } = await openContext(browser, baseUrl, {
      locale,
      theme,
      viewport: { width: 1440, height: 900 },
    });
    try {
      // Overview
      await openDemo(page, baseUrl, `/overview?month=${month}&compare=typical`);
      const overviewPng = saveDesign ? path.join(DESIGN_DIR, "overview.png") : tmp("overview");
      await page.screenshot({ path: overviewPng });
      toWebp(overviewPng, shot("overview"), 2112, 1320);

      // Transactions + Editor (Magnum 5 320 KZT row with receipt)
      await gotoRoute(page, baseUrl, `/transactions?open=${RECEIPT_TX_ID}`);
      await settle(page, 600);
      if (saveDesign) {
        await page.screenshot({ path: path.join(DESIGN_DIR, "transactions.png") });
      }
      // Editor panel keeps its own surface color.
      const editorPanel = page.locator("form").first();
      const editorBox = await editorPanel.boundingBox();
      if (!editorBox) {
        throw new Error("Editor panel not found");
      }
      const editorPng = tmp("editor");
      await page.screenshot({
        path: editorPng,
        clip: {
          x: Math.max(0, editorBox.x),
          y: Math.max(0, editorBox.y),
          width: Math.min(420, editorBox.width),
          height: Math.min(440, editorBox.height),
        },
      });
      toWebp(editorPng, shot("editor"), 840, 880);

      // Net worth, then its savings further down the same page (design full screens)
      await gotoRoute(page, baseUrl, "/net-worth");
      if (saveDesign) {
        await page.screenshot({ path: path.join(DESIGN_DIR, "networth.png") });
      }
      if (saveDesign) {
        await page
          .locator('[data-slot="page"] [data-slot="card"]')
          .nth(NET_WORTH_CARDS.savings)
          .evaluate((card) => card.scrollIntoView({ block: "start" }));
        await settle(page, 600);
        await page.screenshot({ path: path.join(DESIGN_DIR, "savings.png") });
      }

      // Breakdown (design full screen without compare pill)
      if (saveDesign) {
        await gotoRoute(page, baseUrl, `/analytics?month=${month}`);
        await page.screenshot({ path: path.join(DESIGN_DIR, "breakdown.png") });
      }
    } finally {
      await context.close();
    }
  }

  // 2. Blended card crops at their target card widths so charts and layouts measure natively.
  // 2a. Savings hero card (2008x1020 -> 992x504 CSS px, wide enough for the single-row headline)
  {
    const { context, page } = await openContext(browser, baseUrl, {
      locale,
      theme,
      viewport: { width: 1100, height: 1100 },
    });
    try {
      await openDemo(page, baseUrl, "/net-worth");
      await page.addStyleTag({
        content: `
          ${BLEND_CARD_CSS}
          ${HIDE_CHROME_CSS}
          [data-slot="card-header"] { display: none !important; }
        `,
      });
      await page.waitForTimeout(600);
      const heroCard = page
        .locator('[data-slot="page"] [data-slot="card"]')
        .nth(NET_WORTH_CARDS.savings);
      const savingsPng = tmp("savings");
      await clipLocator(page, heroCard, savingsPng, { width: 992, height: 504 });
      toWebp(savingsPng, shot("savings"), 2008, 1020);
    } finally {
      await context.close();
    }
  }

  // 2b. Narrow card crops (496px CSS width): changes, networth, breakdown, trends, month
  {
    const { context, page } = await openContext(browser, baseUrl, {
      locale,
      theme,
      viewport: { width: 496, height: 1800 },
    });
    try {
      // What changed (992x960 -> 496x480 CSS px)
      await openDemo(page, baseUrl, "/net-worth");
      await page.addStyleTag({
        content: `
          ${BLEND_CARD_CSS}
          ${HIDE_CHROME_CSS}
          [data-slot="card-header"] { display: none !important; }
        `,
      });
      await page.waitForTimeout(500);
      const changesCard = page
        .locator('[data-slot="page"] [data-slot="card"]')
        .nth(NET_WORTH_CARDS.changes)
        .locator('[data-slot="card-content"]');
      const changesPng = tmp("changes");
      await clipLocator(page, changesCard, changesPng, { width: 496, height: 480 });
      toWebp(changesPng, shot("changes"), 992, 960);

      // Net worth (912x708 -> 480x373 CSS px, without legend)
      await page.setViewportSize({ width: 480, height: 1800 });
      await gotoRoute(page, baseUrl, "/net-worth");
      await page.addStyleTag({
        content: `
          ${BLEND_CARD_CSS}
          ${HIDE_CHROME_CSS}
          [data-slot="page"] [data-slot="chart-legend"],
          [data-slot="page"] [role="group"] { display: none !important; }
          [data-slot="card"] ~ [data-slot="card"] { visibility: hidden; }
        `,
      });
      await page.waitForTimeout(500);
      const networthContent = page
        .locator('[data-slot="page"] [data-slot="card"]')
        .nth(NET_WORTH_CARDS.worth)
        .locator('[data-slot="card-content"]');
      const networthPng = tmp("networth");
      await clipLocator(page, networthContent, networthPng, { width: 480, height: 373 });
      toWebp(networthPng, shot("networth"), 912, 708);

      // Breakdown + Category trends (both 992x880 -> 496x440 CSS px)
      await page.setViewportSize({ width: 496, height: 1800 });
      await gotoRoute(page, baseUrl, `/analytics?month=${month}&compare=typical`);
      await page.addStyleTag({
        content: `
          ${BLEND_CARD_CSS}
          ${HIDE_CHROME_CSS}
          [data-slot="card-header"] { display: none !important; }
        `,
      });
      await page.waitForTimeout(500);
      const cards = page.locator('[data-slot="page"] [data-slot="card"]');
      const breakdownContent = cards
        .nth(BREAKDOWN_CARDS.categories)
        .locator('[data-slot="card-content"]');
      const breakdownPng = tmp("breakdown");
      await clipLocator(page, breakdownContent, breakdownPng, { width: 496, height: 440 });
      toWebp(breakdownPng, shot("breakdown"), 992, 880);

      const trendsContent = cards
        .nth(BREAKDOWN_CARDS.changes)
        .locator('[data-slot="card-content"]');
      const trendsPng = tmp("trends");
      await clipLocator(page, trendsContent, trendsPng, { width: 496, height: 440 });
      toWebp(trendsPng, shot("trends"), 992, 880);

      // Month totals (992x404 -> 496x202 CSS px)
      await gotoRoute(page, baseUrl, `/overview?month=${month}&compare=typical`);
      await page.addStyleTag({
        content: `
          ${BLEND_CARD_CSS}
          ${HIDE_CHROME_CSS}
        `,
      });
      await page.waitForTimeout(450);
      const summaryCards = page.locator('[data-slot="stat-cards"]').first();
      const monthPng = tmp("month");
      await clipLocator(page, summaryCards, monthPng, { width: 496, height: 202 });
      toWebp(monthPng, shot("month"), 992, 404);
    } finally {
      await context.close();
    }
  }

  // 3. Phone Overview (600x1298 WebP; 780x1688 PNG for design/screens/overview-mobile.png)
  {
    const { context, page } = await openContext(browser, baseUrl, {
      locale,
      theme,
      viewport: { width: 390, height: 844 },
    });
    try {
      await openDemo(page, baseUrl, `/overview?month=${month}&compare=typical`);
      const phonePng = saveDesign ? path.join(DESIGN_DIR, "overview-mobile.png") : tmp("phone");
      await page.screenshot({ path: phonePng });
      toWebp(phonePng, shot("phone"), 600, 1298);
    } finally {
      await context.close();
    }
  }
}

async function main() {
  const month = process.env.SCREENSHOTS_MONTH ?? previousMonth();
  await mkdir(DESIGN_DIR, { recursive: true });
  const tmpDir = await mkdtemp(path.join(tmpdir(), "aqmoney-shots-"));
  // the browser first: when it is missing, no preview server is left running
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
  });
  const server = await startPreviewServer().catch(async (error: unknown) => {
    await browser.close();
    throw error;
  });

  try {
    for (const locale of LOCALES) {
      for (const theme of THEMES) {
        console.log(`Capturing ${locale} / ${theme} (${month})...`);
        await captureLocaleTheme(browser, server.url, tmpDir, locale, theme, month);
      }
    }
    console.log("Done capturing screenshots.");
  } finally {
    await browser.close();
    server.stop();
    await rm(tmpDir, { recursive: true, force: true });
  }
}

await main();
