#!/usr/bin/env node
// Renders a release video's story.html frame by frame.
//
//   node scripts/render.mjs <video-dir> [--probe 1,4.5,8] [--out name]
//
// Serves <video-dir>, loads story.html at 1600×900 and device scale 1.2 (1920×1080), waits for
// `Kit.ready`, then for each frame at 30 fps calls `Kit.seek(t)` and pipes a screenshot into
// ffmpeg: <video-dir>/<name>.mp4 (h264, yuv420p) and outro.png at the outro's hold.
// With --probe it renders only those seconds to probe/<t>.png and tiles them into sheet.png.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { launch, serve } from "./lib.mjs";

const FPS = 30;
const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const dirArg = args[0];
if (!dirArg || dirArg.startsWith("--")) {
  console.error("usage: render.mjs <video-dir> [--probe 1,4.5,8] [--out name]");
  process.exit(1);
}
const dir = resolve(dirArg);
const probe = flag("--probe")?.split(",").map(Number);
const name = flag("--out") ?? basename(dir);

/** Runs ffmpeg with `args`; resolves when it exits cleanly. */
function ffmpeg(ffArgs, input) {
  const child = spawn("ffmpeg", ["-loglevel", "error", "-y", ...ffArgs], {
    stdio: [input ? "pipe" : "ignore", "inherit", "inherit"],
  });
  const done = new Promise((ok, fail) => {
    child.on("exit", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}`))));
  });
  return { stdin: child.stdin, done };
}

const server = await serve(dir);
const browser = await launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1.2,
  });
  page.on("pageerror", (error) => console.error("story:", error.message));
  page.on("console", (msg) => msg.type() === "error" && console.error("story:", msg.text()));
  await page.goto(`${server.url}/story.html`);
  // a story whose setup throws never sets a duration; its error is printed above the timeout
  await page.waitForFunction(() => window.Kit?.duration > 0, null, { timeout: 30_000 });
  await page.evaluate(() => window.Kit.ready);
  const { duration, outroHold } = await page.evaluate(() => ({
    duration: window.Kit.duration,
    outroHold: window.Kit.outroHold,
  }));
  const shot = async (t) => {
    await page.evaluate((t) => window.Kit.seek(t), t);
    return page.screenshot();
  };

  if (probe) {
    const out = join(dir, "probe");
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out);
    for (const t of probe) {
      await page.evaluate((t) => window.Kit.seek(t), t);
      await page.screenshot({ path: join(out, `${t}.png`) });
    }
    // a contact sheet, three across, in the order the times were given
    const cols = Math.min(3, probe.length);
    const rows = Math.ceil(probe.length / cols);
    const inputs = probe.flatMap((t) => ["-i", join(out, `${t}.png`)]);
    const pads = probe.map((_, i) => `[${i}]scale=960:540[s${i}]`).join(";");
    const layout = probe
      .map((_, i) => `${(i % cols) * 960}_${Math.floor(i / cols) * 540}`)
      .join("|");
    const filter =
      probe.length === 1
        ? "[0]scale=960:540"
        : `${pads};${probe.map((_, i) => `[s${i}]`).join("")}xstack=inputs=${probe.length}:layout=${layout}:fill=black`;
    await ffmpeg([...inputs, "-filter_complex", filter, "-frames:v", "1", join(dir, "sheet.png")])
      .done;
    console.log(`probe: ${probe.join(", ")} s → ${join(dir, "sheet.png")} (${cols}×${rows})`);
  } else {
    const mp4 = join(dir, `${name}.mp4`);
    const { stdin, done } = ffmpeg(
      [
        "-f",
        "image2pipe",
        "-framerate",
        String(FPS),
        "-c:v",
        "png",
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        mp4,
      ],
      true,
    );
    const frames = Math.round(duration * FPS);
    const started = Date.now();
    for (let f = 0; f < frames; f++) {
      const png = await shot(f / FPS);
      if (!stdin.write(png)) {
        await once(stdin, "drain");
      }
      if (f % FPS === 0) {
        process.stdout.write(`\r${(f / FPS).toFixed(0)}/${duration.toFixed(1)} s`);
      }
    }
    stdin.end();
    await done;
    await page.evaluate((t) => window.Kit.seek(t), outroHold);
    await page.screenshot({ path: join(dir, "outro.png") });
    const secs = ((Date.now() - started) / 1000).toFixed(0);
    console.log(
      `\n${mp4}: ${frames} frames, ${(frames / FPS).toFixed(2)} s, 1920×1080 @ ${FPS} fps (${secs} s to render)`,
    );
    console.log(join(dir, "outro.png"));
  }
} finally {
  await browser.close();
  server.close();
}
