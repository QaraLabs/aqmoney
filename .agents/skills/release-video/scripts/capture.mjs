#!/usr/bin/env node
// Captures the beats of a release video from the real app in demo mode.
//
//   node scripts/capture.mjs <staging-dir> <video-dir> [--app http://localhost:3000]
//
// Opens the app's demo (`/demo`, fictional data, nothing saved) in a fresh headless browser at
// 1440×900, dark theme, English, and runs `<staging-dir>/drive.mjs`, whose default export walks
// the flow and calls `beat(name, targets)` at each moment the video needs. A beat writes
// `<video-dir>/beats/<name>.png` (2x) and `<name>.json` with the page-pixel boxes of its
// targets ({ key: selector or box }), which the story's camera and cursor aim at.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { launch } from "./lib.mjs";

const [stagingArg, outArg, ...rest] = process.argv.slice(2);
if (!stagingArg || !outArg) {
  console.error("usage: capture.mjs <staging-dir> <video-dir> [--app URL]");
  process.exit(1);
}
const appAt = rest.indexOf("--app");
const app = appAt >= 0 ? rest[appAt + 1] : "http://localhost:3000";
const staging = resolve(stagingArg);
const out = resolve(outArg);
mkdirSync(join(out, "beats"), { recursive: true });

const browser = await launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: "dark",
  locale: "en-GB",
  reducedMotion: "reduce",
});
// English whatever the machine's languages; the app reads this cookie first
await context.addCookies([{ name: "PARAGLIDE_LOCALE", value: "en", url: app }]);
const page = await context.newPage();

/** Hides the demo banner, which would date every frame as a demo. */
const hideDemoBanner = () =>
  page.evaluate(() => {
    for (const note of document.querySelectorAll('[role="note"]')) {
      if (note.querySelector("button")?.textContent?.includes("Leave the demo")) {
        note.style.display = "none";
      }
    }
  });

async function beat(name, targets = {}) {
  await hideDemoBanner();
  // let a popover or a chart finish settling
  await page.waitForTimeout(400);
  const boxes = {};
  for (const [key, selector] of Object.entries(targets)) {
    // a box given as { x, y, width, height } is kept as is: a point the drive computed
    const box =
      typeof selector === "string" ? await page.locator(selector).first().boundingBox() : selector;
    if (!box) {
      throw new Error(`beat ${name}: no box for ${key} (${selector})`);
    }
    boxes[key] = box;
  }
  await page.screenshot({ path: join(out, "beats", `${name}.png`) });
  writeFileSync(
    join(out, "beats", `${name}.json`),
    JSON.stringify({ viewport: { width: 1440, height: 900 }, boxes }, null, 2),
  );
  console.log(`beat ${name}`, Object.keys(boxes).join(" "));
}

/** Opens a path of the app inside the demo, starting the demo on the first call. */
let started = false;
async function open(path) {
  if (!started) {
    await page.goto(`${app}/demo?redirect=${encodeURIComponent(path)}`);
    started = true;
  } else {
    await page.goto(`${app}${path}`);
  }
  await page.waitForLoadState("networkidle");
  await page.waitForSelector('[data-slot="card"]');
  await hideDemoBanner();
}

const { default: drive } = await import(pathToFileURL(join(staging, "drive.mjs")).href);
try {
  await drive({ page, beat, open });
} finally {
  await browser.close();
}
