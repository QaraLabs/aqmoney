// Captures the demo screenshots used in the README and in design/screens/.
// Boots `vp -C apps/web preview` against the built web app (or uses BASE_URL when provided) and
// drives headless Chromium through `/demo` in English, in the dark and light themes.
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

import { chromium } from "playwright-core";
import type { Page } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const README_DIR = path.join(ROOT, "apps/web/public/landing/en");
const DESIGN_DIR = path.join(ROOT, "design/screens");

const THEMES = ["dark", "light"] as const;
const PORT = Number(process.env.SCREENSHOTS_PORT ?? 4189);
// Demo transaction #22 (Magnum, 5 320 KZT, with a fiscal receipt) in packages/core/src/shared/api/zenmoney/fixture.ts.
const RECEIPT_TX_ID = "60000000-0000-4000-8000-000000000022";

// Where Savings is among Net worth's cards, top to bottom.
const SAVINGS_CARD = 1;

// The demo's day: the last 28th to pass. Early in a month there is
// little to show.
function lateInMonth(now = new Date()): Date {
  const back = now.getDate() < 28 ? 1 : 0;
  return new Date(now.getFullYear(), now.getMonth() - back, 28, 12);
}
const TODAY = lateInMonth();

function previousMonth(): string {
  const prev = new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 1);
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

function toWebp(pngPath: string, webpPath: string) {
  if (useCwebp) {
    execFileSync("cwebp", ["-quiet", "-q", "90", pngPath, "-o", webpPath]);
    return;
  }
  const args = ["-y", "-loglevel", "error", "-i", pngPath, "-c:v", "libwebp", "-quality", "90"];
  execFileSync("ffmpeg", [...args, webpPath]);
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

async function settle(page: Page, extraMs = 450) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () => document.querySelectorAll('[aria-busy="true"]').length === 0,
    undefined,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(extraMs);
}

async function openContext(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  baseUrl: string,
  {
    theme,
    viewport,
  }: {
    theme: (typeof THEMES)[number];
    viewport: { width: number; height: number };
  },
) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    locale: "en-US",
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  const origin = new URL(baseUrl);
  await context.addCookies([
    {
      name: "PARAGLIDE_LOCALE",
      value: "en",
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
  await context.clock.setFixedTime(TODAY);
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

type Browser = Awaited<ReturnType<typeof chromium.launch>>;

/** The README's picture, the Overview, in one theme. */
async function captureReadme(
  browser: Browser,
  baseUrl: string,
  tmpDir: string,
  theme: (typeof THEMES)[number],
  month: string,
) {
  const { context, page } = await openContext(browser, baseUrl, {
    theme,
    // as tall as the chart by day needs to be whole
    viewport: { width: 1440, height: 1010 },
  });
  try {
    await openDemo(page, baseUrl, `/overview?month=${month}&compare=typical`);
    const png = path.join(tmpDir, `overview-${theme}.png`);
    await page.screenshot({ path: png });
    toWebp(png, path.join(README_DIR, `overview-${theme}.webp`));
  } finally {
    await context.close();
  }
}

const save = (page: Page, name: string) =>
  page.screenshot({ path: path.join(DESIGN_DIR, `${name}.png`) });

/** The full screens the design file keeps, in English and dark. */
async function captureDesign(browser: Browser, baseUrl: string, month: string) {
  const overview = `/overview?month=${month}&compare=typical`;
  const look = { theme: "dark" } as const;

  const laptop = await openContext(browser, baseUrl, {
    ...look,
    viewport: { width: 1440, height: 900 },
  });
  try {
    const { page } = laptop;
    await openDemo(page, baseUrl, overview);
    await save(page, "overview");
    await gotoRoute(page, baseUrl, `/transactions?open=${RECEIPT_TX_ID}`);
    await save(page, "transactions");
    await gotoRoute(page, baseUrl, "/net-worth");
    await save(page, "networth");
    // its savings, further down the same page
    await page
      .locator('[data-slot="page"] [data-slot="card"]')
      .nth(SAVINGS_CARD)
      .evaluate((card) => card.scrollIntoView({ block: "start" }));
    await settle(page, 600);
    await save(page, "savings");
    await gotoRoute(page, baseUrl, `/analytics?month=${month}`);
    await save(page, "breakdown");
  } finally {
    await laptop.context.close();
  }

  const phone = await openContext(browser, baseUrl, {
    ...look,
    viewport: { width: 390, height: 844 },
  });
  try {
    await openDemo(phone.page, baseUrl, overview);
    await save(phone.page, "overview-mobile");
  } finally {
    await phone.context.close();
  }
}

async function main() {
  const month = process.env.SCREENSHOTS_MONTH ?? previousMonth();
  await mkdir(DESIGN_DIR, { recursive: true });
  await mkdir(README_DIR, { recursive: true });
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
    console.log(`Capturing ${month}...`);
    // side by side: the pictures share nothing but the server
    await Promise.all([
      captureDesign(browser, server.url, month),
      ...THEMES.map((theme) => captureReadme(browser, server.url, tmpDir, theme, month)),
    ]);
    console.log("Done capturing screenshots.");
  } finally {
    await browser.close();
    server.stop();
    await rm(tmpDir, { recursive: true, force: true });
  }
}

await main();
