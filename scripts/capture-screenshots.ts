// Captures the demo screenshots used on the landing page, in the README, and in design/screens/.
// Boots `vp -C apps/web preview` against the built web app (or uses BASE_URL when provided) and
// drives headless Chromium through `/demo` in English and Russian, dark and light themes.
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

import { chromium } from "playwright-core";
import type { Page } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const LANDING_DIR = path.join(ROOT, "apps/web/public/landing");
const DESIGN_DIR = path.join(ROOT, "design/screens");

const LOCALES = ["en", "ru"] as const;
const THEMES = ["dark", "light"] as const;
const PORT = Number(process.env.SCREENSHOTS_PORT ?? 4189);
// Demo transaction #22 (Magnum, 5 320 KZT, with a fiscal receipt) in apps/web/src/shared/api/zenmoney/fixture.ts.
const RECEIPT_TX_ID = "60000000-0000-4000-8000-000000000022";

// Where Savings is among Net worth's cards, top to bottom.
const SAVINGS_CARD = 2;

// The demo's day: the last 28th to pass. The cards are cropped at fixed heights, and early in a month
// their rows are not the same ones.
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

// The landing page shows the whole Overview and one card from each of three screens, with nothing
// behind it, on a laptop and in the phone's own layout. The sizes, at twice the ones here, are `SIZES` in
// apps/web/src/routes/-components/landing-shot.tsx.
interface Shot {
  readonly name: string;
  readonly route: (month: string) => string;
  /** The card's place among the page's, top to bottom, and how much of it to take. */
  readonly card?: { readonly index: number; readonly laptop: number; readonly phone: number };
  readonly laptop: { readonly width: number; readonly height: number };
}

const PHONE = { width: 390, height: 720 };
const TALL = 1400;
const SHOTS: ReadonlyArray<Shot> = [
  {
    name: "overview",
    route: (month) => `/overview?month=${month}&compare=typical`,
    laptop: { width: 1440, height: 900 },
  },
  {
    name: "budget",
    route: () => "/budget",
    card: { index: 1, laptop: 570, phone: 570 },
    laptop: { width: 1040, height: TALL },
  },
  {
    name: "transactions",
    route: () => "/transactions",
    // its first three days
    card: { index: 0, laptop: 552, phone: 552 },
    laptop: { width: 1040, height: TALL },
  },
  {
    name: "networth",
    route: () => "/net-worth",
    card: { index: 0, laptop: 400, phone: 392 },
    laptop: { width: 1496, height: TALL },
  },
];

const CARD_ALONE_CSS = `
  html, body, :has([data-slot="page"]), [data-slot="page"], [data-slot="card"] {
    background: transparent !important;
  }
`;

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

/** The landing page's pictures (and the README's, its Overview) in one language and theme. */
async function captureLanding(
  browser: Browser,
  baseUrl: string,
  tmpDir: string,
  locale: (typeof LOCALES)[number],
  theme: (typeof THEMES)[number],
  month: string,
) {
  const outDir = path.join(LANDING_DIR, locale);
  await mkdir(outDir, { recursive: true });
  for (const { name, route, card, laptop } of SHOTS) {
    for (const device of ["laptop", "phone"] as const) {
      const phone = card ? { ...PHONE, height: TALL } : PHONE;
      const viewport = device === "laptop" ? laptop : phone;
      const { context, page } = await openContext(browser, baseUrl, { locale, theme, viewport });
      try {
        await openDemo(page, baseUrl, route(month));
        const file = `${name}${device === "phone" ? "-phone" : ""}-${theme}`;
        const png = path.join(tmpDir, `${locale}-${file}.png`);
        if (card) {
          await page.addStyleTag({ content: CARD_ALONE_CSS });
          const box = await page
            .locator('[data-slot="page"] [data-slot="card"]')
            .nth(card.index)
            .boundingBox();
          if (!box) {
            throw new Error(`No card ${card.index} on ${name}`);
          }
          const clip = { ...box, height: card[device] };
          await page.screenshot({ path: png, omitBackground: true, clip });
        } else {
          await page.screenshot({ path: png });
        }
        toWebp(png, path.join(outDir, `${file}.webp`));
      } finally {
        await context.close();
      }
    }
  }
}

const save = (page: Page, name: string) =>
  page.screenshot({ path: path.join(DESIGN_DIR, `${name}.png`) });

/** The full screens the design file keeps, in English and dark. */
async function captureDesign(browser: Browser, baseUrl: string, month: string) {
  const overview = `/overview?month=${month}&compare=typical`;
  const look = { locale: "en", theme: "dark" } as const;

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
      ...LOCALES.map(async (locale) => {
        for (const theme of THEMES) {
          await captureLanding(browser, server.url, tmpDir, locale, theme, month);
        }
      }),
    ]);
    console.log("Done capturing screenshots.");
  } finally {
    await browser.close();
    server.stop();
    await rm(tmpDir, { recursive: true, force: true });
  }
}

await main();
