---
name: release-video
description: Experimental. Make a short release video (20–30 s, 1920×1080 MP4 plus an outro PNG) of what changed in AqMoney since the last release, built from the real app in demo mode with added motion (camera punch-ins, cursor, captions, outro). Use when asked for a release, launch, demo or announcement video or clip of a AqMoney version.
---

# Release videos (experimental)

Two to three numbered beats, each a thing a user can now do, then an outro card held ~3 s.
The pixels are the real app: `capture.mjs` drives the demo (`/demo`, fictional Kazakh-bank data)
in headless Chromium and screenshots each moment the video needs; `story.html` shows those
screenshots in a window and adds the motion. Every frame is a pure function of time
(`Kit.seek(t)`, no CSS animations or timers), so `render.mjs` seeks frame by frame and a re-render
is identical. Modelled on T3 Code's `launch-video` skill.

Layout: `scripts/` (capture, render, new.sh, lib), `template/` (kit.js, story.html shell, logo.svg),
`stagings/<version>/` (drive.mjs + story.html per release; `1.1.0` is the finished example).
Needs this folder's `node_modules` (`npm i` here: `playwright-core`), a Chromium in the Playwright
cache (or `CHROME=/path`), `ffmpeg` on PATH (no `drawtext` needed), and the app at
http://localhost:3000 (`vp run dev` from the repo root).

## Workflow

1. **Read what changed.** `git log v<prev>..v<new>` and the version's
   entry in `apps/web/CHANGELOG.md`. Then read the components the features touch. Pick 2–3
   features a user would notice; each gets one beat.
2. **Write the story first**: per beat, the action and its visible payoff, in a user's words
   ("type `type:` and pick Expense; the list narrows"). One caption per beat.
3. **Stage.** Copy `stagings/<prev>/` to `stagings/<new>/` and rewrite `drive.mjs`. Its default
   export gets `{ page, beat, open }`: `open(path)` starts or continues the demo at a path,
   `beat(name, { key: selector | {x, y, width, height} })` saves `beats/<name>.png` (2880×1800)
   and the targets' page-pixel boxes in `<name>.json`. Record a box for everything the camera or
   cursor aims at, _in the beat where it is aimed at_ (layouts move between beats).
4. **Capture**: `node scripts/capture.mjs stagings/<new> <video-dir>`. Look at the beats (tile
   them with ffmpeg `xstack`, or Read a few) before writing motion.
5. **Write the story**: `scripts/new.sh <video-dir> stagings/<new>` copies kit.js, logo.svg and the
   staging's story.html in (without a staging story, the template shell). Edit the staging's
   story.html and re-run `new.sh` so the staging stays the source. Config is documented at the
   top of `template/kit.js`: `beats`, `camera`, `cursor`, `captions`, `outro`, `end`.
6. **Probe**: `node scripts/render.mjs <video-dir> --probe 1,2,3.5,...` renders those seconds
   (~0.3 s each) to `probe/<t>.png` and `sheet.png`. Read the sheet, then full-size frames for
   small text. Repeat until every beat is legible and framed.
7. **Render**: `node scripts/render.mjs <video-dir> --out aqmoney-<version>` gives the MP4
   (h264, yuv420p, crf 18, 30 fps; ~1 min for 26 s) and `outro.png`. Check frames pulled from
   the MP4 itself (`ffmpeg -i x.mp4 -vf "select=...,scale=640:360,tile=3x5" -frames:v 1 s.png`).
8. **Hand back** the MP4, outro.png, a contact sheet, the caption copy, and what you verified by
   looking versus assumed.

## Rules

- **Demo data only.** Never sign in with a real token; capture only through `/demo`. No real
  finance data, names or accounts in a frame.
- **Readable on a phone.** Captions are 40px. Zoom 1.5–2× on what the beat is about; text under
  ~14px after zoom needs more zoom or cutting.
- **Slow enough to follow.** Hold 1–1.5 s after each payoff; a viewer sees the result before the
  next beat starts. Captions never overlap (the kit throws).
- **Only what shipped.** Show features in the release notes, enabled by default.
- **Every pixel the camera moves is the real UI.** Motion is added; the app is not redrawn.

## Traps (hit while making 1.1.0)

- **Open popups make the page inert.** With the search's list open, `getByRole` cannot find the
  rest of the page. Find controls by attribute (`button[aria-label="Summary"]`), and note the
  tooltip trigger overwrites a toggle's `data-slot`.
- **Escape in the search clears it** once the list is closed (list open: closes it). Click
  elsewhere to settle the field instead.
- **A half-typed qualifier is a free-text search** (`am` matches nothing), so typing beats show
  the empty state behind and have no list box; target only the field there.
- **Hover is in the screenshot.** Hover what the cursor will click before the beat (the app's
  own highlight then matches) and move the mouse to `(5, 5)` after a click, or a stray row stays
  highlighted.
- **Chart axes.** To map days to x on the spending chart, use only the x axis's labels (lowest
  row): the y axis has a `0` label too, and mixing it in drew the range on 3–5 Nov instead of
  8–16. Recorded days are zero-size boxes passed to `beat` directly.
- **Layouts shift between beats.** Opening the Summary pane moves the toolbar; aim the click at
  the box from the beat _before_ the pane opened, and cut (fade ≤ 0.1) rather than crossfade
  when the layout moves, or the two layouts ghost.
- **Camera clamping.** The stage always covers the screen, so a target near an edge stops short
  of the requested screen position (search box near the top sits higher than `y`).
- **Stop-motion.** Typing and drags are one beat per step with `fade: 0` (0.25–0.3 s apart);
  the drag's cursor steps use the per-step `at` box recorded in each beat.
- **Outro.** The stage fades out before the card fades in; a straight crossfade put the
  headline over the app for a few frames.
- Headless Chromium has `reducedMotion: "reduce"` in capture, so app transitions are settled;
  `beat` still waits 400 ms for popovers and charts.
