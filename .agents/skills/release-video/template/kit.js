const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);

const lerp = (a, b, u) => a + (b - a) * u;

const $ = (sel) => document.querySelector(sel);

// The release-video kit: a 1600×900 canvas where every pixel is a pure function of time.
// `Kit.story(config)` loads the beats; `Kit.seek(t)` draws second t. Nothing here uses CSS
// animations or timers, so render.mjs can seek frame by frame and get the same frame every run.
//
// config = {
//   beats:    [[name, at, fade = 0.3], ...]    beats/<name>.png from `at`; fade 0 is a hard cut
//   camera:   [{ t, on?, fx?, fy?, s = 1, y? }] centre target `on` at screen height y, scale s
//             (s >= 1; the stage stays covering the screen, so near an edge it stops short)
//   cursor:   [{ t, at, fx?, fy?, click?, o? }] the pointer's tip on target `at`; o = opacity
//   captions: [[selector, from, to], ...]       never two at once (throws)
//   outro:    { at, fade = 0.6 }                the .outro card; the stage fades out under it
//   end:      seconds                           the video's length
// }
// A target is "<beat>:<key>", a box that capture.mjs recorded in beats/<beat>.json, and fx/fy
// pick a point in it (0.5 = centre). Between two steps camera and cursor ease in and out; two
// steps at the same t jump.
(() => {
  const W = 1600;
  const H = 900;
  // the window the app is shown in, in canvas px; the beats scale into it
  const WIN = { x: 200, y: 28, w: 1200, h: 750 };

  let resolveReady;
  const Kit = {
    W,
    H,
    WIN,
    ready: new Promise((resolve) => {
      resolveReady = resolve;
    }),
    duration: 0,
    outroHold: 0,
  };
  window.Kit = Kit;

  const boxes = {};
  let k = 1;
  let cfg;
  let layers = [];
  let camera = [];
  let cursor = [];
  let caps = [];

  /** A target's point in canvas px (camera at rest). */
  function point(target, fx = 0.5, fy = 0.5) {
    if (Array.isArray(target)) {
      return { x: WIN.x + k * target[0], y: WIN.y + k * target[1] };
    }
    const [beat, key] = target.split(":");
    const box = boxes[beat]?.[key];
    if (!box) {
      throw new Error(`Kit: no target ${target}`);
    }
    return { x: WIN.x + k * (box.x + box.width * fx), y: WIN.y + k * (box.y + box.height * fy) };
  }

  /** The step pair around t and how far between them, eased. */
  function between(steps, t) {
    if (t <= steps[0].t) {
      return [steps[0], steps[0], 0];
    }
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i].t <= t) {
        const a = steps[i];
        const b = steps[i + 1];
        if (!b) {
          return [a, a, 0];
        }
        return [a, b, ease(clamp((t - a.t) / (b.t - a.t)))];
      }
    }
  }

  Kit.story = async (config) => {
    cfg = config;
    const names = [...new Set(config.beats.map(([name]) => name))];
    const extra = [...config.camera, ...config.cursor]
      .flatMap((s) => [s.on, s.at])
      .flatMap((x) => (typeof x === "string" ? x.split(":")[0] : []));
    await Promise.all(
      [...new Set([...names, ...extra])].map(async (name) => {
        const res = await fetch(`beats/${name}.json`);
        if (!res.ok) {
          throw new Error(`Kit: no beats/${name}.json`);
        }
        const json = await res.json();
        boxes[name] = json.boxes;
        k = WIN.w / json.viewport.width;
      }),
    );
    const app = $("#app");
    layers = config.beats.map(([name, at, fade = 0.3]) => {
      const img = new Image();
      img.src = `beats/${name}.png`;
      img.className = "beat";
      app.append(img);
      return { img, at, fade };
    });
    await Promise.all(layers.map((l) => l.img.decode()));
    camera = config.camera.map((s) => {
      const p = s.on ? point(s.on, s.fx, s.fy) : { x: W / 2, y: H / 2 };
      return { t: s.t, x: p.x, y: p.y, s: s.s ?? 1, sy: s.y ?? (s.on ? 400 : H / 2) };
    });
    cursor = config.cursor.map((s) => ({ ...s, ...point(s.at, s.fx, s.fy), o: s.o ?? 1 }));
    caps = config.captions.map(([sel, from, to]) => {
      const el = $(sel);
      if (!el) {
        throw new Error(`Kit: no caption ${sel}`);
      }
      return { el, from, to };
    });
    const sorted = [...caps].sort((a, b) => a.from - b.from);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].from < sorted[i - 1].to) {
        throw new Error(`Kit: captions overlap at ${sorted[i].from}s`);
      }
    }
    Kit.duration = config.end;
    Kit.outroHold = config.outro ? config.outro.at + (config.outro.fade ?? 0.6) + 1 : config.end;
    await document.fonts.ready;
    Kit.seek(0);
    resolveReady(true);
  };

  Kit.seek = (t) => {
    // beats: the current one over the one before while it fades in
    let cur = 0;
    layers.forEach((l, i) => {
      if (l.at <= t) {
        cur = i;
      }
    });
    // (the first beat has nothing under it to fade from, so it is there from the start)
    const op = cur > 0 && layers[cur].fade > 0 ? clamp((t - layers[cur].at) / layers[cur].fade) : 1;
    layers.forEach((l, i) => {
      l.img.style.opacity = i === cur ? op : i === cur - 1 && op < 1 ? 1 : 0;
    });

    // camera: canvas point (x, y) lands at screen (W/2, sy) at scale s
    const [a, b, u] = between(camera, t);
    const s = lerp(a.s, b.s, u);
    const x = lerp(a.x, b.x, u);
    const y = lerp(a.y, b.y, u);
    const sy = lerp(a.sy, b.sy, u);
    // kept inside the stage, so a punch-in near an edge never shows past the backdrop
    const tx = clamp(W / 2 - s * x, W - s * W, 0);
    const ty = clamp(sy - s * y, H - s * H, 0);
    $("#stage").style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;

    // cursor, with a ripple for 0.5 s after each click
    if (cursor.length) {
      const [c0, c1, cu] = between(cursor, t);
      const el = $("#cursor");
      const click = cursor.findLast((c) => c.click && c.t <= t && t - c.t < 0.5);
      const press = click ? 1 - 0.12 * Math.sin(clamp((t - click.t) / 0.25) * Math.PI) : 1;
      el.style.opacity = lerp(c0.o, c1.o, cu);
      // it grows with the camera, but only by the square root, so a punch-in does not make it huge
      el.style.transform = `translate(${lerp(c0.x, c1.x, cu)}px, ${lerp(c0.y, c1.y, cu)}px) scale(${press / Math.sqrt(s)})`;
      const ring = $("#ripple");
      if (click) {
        const r = clamp((t - click.t) / 0.5);
        ring.style.opacity = 0.7 * (1 - r);
        ring.style.transform = `translate(${click.x}px, ${click.y}px) scale(${(0.3 + 1.2 * ease(r)) / Math.sqrt(s)})`;
      } else {
        ring.style.opacity = 0;
      }
    }

    // captions rise in and fade out over 0.3 s
    for (const c of caps) {
      const o = Math.min(clamp((t - c.from) / 0.3), clamp((c.to - t) / 0.3));
      c.el.style.opacity = o;
      c.el.style.transform = `translate(-50%, ${(1 - clamp((t - c.from) / 0.3)) * 12}px)`;
    }

    // outro over the stage
    if (cfg.outro) {
      // the stage leaves in the first 60% of the fade and the card arrives in the last 60%, so
      // the headline is never read over the app
      const fade = cfg.outro.fade ?? 0.6;
      const out = clamp((t - cfg.outro.at) / (fade * 0.6));
      const o = clamp((t - cfg.outro.at - fade * 0.4) / (fade * 0.6));
      $(".outro").style.opacity = o;
      $(".outro .inner").style.transform =
        `translateY(${(1 - ease(o)) * 24}px) scale(${0.97 + 0.03 * ease(o)})`;
      $("#stage").style.opacity = 1 - out;
      $(".caps").style.opacity = 1 - out;
    }
  };

  // ?t=12.5 opens the story at that second, for looking at it in a browser
  void Kit.ready.then(() => {
    const t = new URLSearchParams(location.search).get("t");
    if (t !== null) {
      Kit.seek(Number(t));
    }
  });
})();
