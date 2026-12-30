// packages/core names colours as CSS: the palette's variables, a category's own colour held to the lightness that
// reads on the theme, and tints mixed into the surface. React Native knows hex only, so they are worked out here.

type Rgb = readonly [r: number, g: number, b: number];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function toOklab([r, g, b]: Rgb): Rgb {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459945 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const inGamut = (rgb: Rgb) => rgb.every((c) => c >= -0.0005 && c <= 1.0005);

/** The colour at this lightness, its hue kept and its chroma brought down until the screen can show it. */
function withLightness(rgb: Rgb, low: number, high: number): Rgb {
  const [L, a, b] = toOklab(rgb);
  const lightness = clamp(L, low, high);
  let [least, most] = [0, 1];
  if (inGamut(fromOklab([lightness, a, b]))) {
    least = 1;
  } else {
    for (let i = 0; i < 12; i++) {
      const middle = (least + most) / 2;
      if (inGamut(fromOklab([lightness, a * middle, b * middle]))) {
        least = middle;
      } else {
        most = middle;
      }
    }
  }
  return fromOklab([lightness, a * least, b * least]);
}

const byte = (c: number) =>
  Math.round(clamp(c, 0, 1) * 255)
    .toString(16)
    .padStart(2, "0");
const toHex = (rgb: Rgb) => `#${rgb.map(byte).join("")}`;

function parse(color: string): Rgb {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (hex) {
    const [, r = "0", g = "0", b = "0"] = hex;
    return [
      Number.parseInt(r, 16) / 255,
      Number.parseInt(g, 16) / 255,
      Number.parseInt(b, 16) / 255,
    ];
  }
  const [r = 0, g = 0, b = 0] = (color.match(/\d+/g) ?? []).map(Number);
  return [r / 255, g / 255, b / 255];
}

export interface CssPalette {
  /** By CSS variable name, without the dashes. Hex. */
  readonly variables: Readonly<Record<string, string>>;
  /** The lightness a category's own colour is held to. */
  readonly categoryLightness: readonly [low: number, high: number];
}

/** A colour from packages/core as hex. */
export function resolveColor(css: string, palette: CssPalette): string {
  const variable = /^var\(--([\w-]+)\)$/.exec(css);
  if (variable) {
    const value = palette.variables[variable[1] ?? ""];
    if (value === undefined) {
      throw new Error(`No colour named ${css}`);
    }
    return value;
  }
  const own = /^oklch\(from (rgb\([^)]+\)|#\w{6}) /.exec(css);
  if (own) {
    return toHex(withLightness(parse(own[1] ?? ""), ...palette.categoryLightness));
  }
  const mix = /^color-mix\(in oklab, (.+) (\d+)%, ([^,]+)\)$/.exec(css);
  if (mix) {
    const [, color = "", weight = "0", ground = ""] = mix;
    const share = Number(weight) / 100;
    const a = toOklab(parse(resolveColor(color, palette)));
    const b = toOklab(parse(resolveColor(ground, palette)));
    const at = (i: 0 | 1 | 2) => a[i] * share + b[i] * (1 - share);
    return toHex(fromOklab([at(0), at(1), at(2)]));
  }
  return toHex(parse(css));
}

/** A hex colour with an opacity. */
export const alpha = (hex: string, opacity: number): string => `${hex}${byte(opacity)}`;
