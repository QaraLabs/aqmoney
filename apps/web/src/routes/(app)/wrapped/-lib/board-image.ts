import { GOLD_PETALS, INK_PETALS, LOGO_VIEW } from "#/components/logo.tsx";

import { POSTERS } from "./posters.ts";
import type { Poster } from "./posters.ts";

// The board that ends Year Wrapped: the year's findings as tiles in the colours of their cards. One
// drawing is both what the screen shows and the picture that is saved. It is drawn on a canvas in
// this browser and nothing is uploaded.

const FONT = '"Inter Variable", system-ui, sans-serif';
const BOARD = "#0d0d0f";
const TILE = "#18181c";
const INK = "#f2efe8";
const MUTED = "#9a978f";
const GAP = 16;
const RADIUS = 28;
const INSET = 36;

export type TileArt =
  | { readonly kind: "line"; readonly values: ReadonlyArray<number> }
  /** Purchases on each day of the year; `row` is the weekday that stands out, Monday first. */
  | {
      readonly kind: "days";
      readonly days: ReadonlyArray<number>;
      readonly offset: number;
      readonly row: number;
    };

export interface BoardTile {
  readonly poster: Poster;
  readonly value: string;
  readonly label: string;
  /** With a picture the tile takes a row of its own; without, it can share one. */
  readonly art?: TileArt;
}

export interface Board {
  readonly name: string;
  readonly title: string;
  /** The large tile: the most expensive month among the others. */
  readonly hero?: {
    readonly label: string;
    readonly value: string;
    readonly note: string;
    readonly months: ReadonlyArray<{ readonly name: string; readonly value: number }>;
  };
  readonly tiles: ReadonlyArray<BoardTile>;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The board's size in the picture: across a desktop, or tall for a phone. */
export const boardSize = (tall: boolean) =>
  tall ? { width: 1080, height: 1620 } : { width: 1600, height: 1000 };

/** Rows of tiles: one with a picture stands alone, two without share a row. */
function rowsOf(tiles: ReadonlyArray<BoardTile>): Array<Array<BoardTile>> {
  const rows: Array<Array<BoardTile>> = [];
  for (const tile of tiles) {
    const last = rows.at(-1);
    if (!tile.art && last?.length === 1 && !last[0]?.art) {
      last.push(tile);
    } else {
      rows.push([tile]);
    }
  }
  return rows;
}

export async function drawBoard(
  canvas: HTMLCanvasElement,
  board: Board,
  { tall }: { tall: boolean },
) {
  const { width, height } = boardSize(tall);
  await document.fonts.load(`600 40px ${FONT}`);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2D canvas");
  }

  /** One line of text on its baseline, smaller when it would not fit `max`. */
  const text = (
    value: string,
    x: number,
    y: number,
    {
      size,
      fill,
      max,
      weight = 600,
      align = "left",
    }: {
      size: number;
      fill: string;
      max: number;
      weight?: number;
      align?: CanvasTextAlign;
    },
  ) => {
    let fitted = size;
    do {
      context.font = `${weight} ${fitted}px ${FONT}`;
      context.letterSpacing = `${fitted > 44 ? -0.04 * fitted : 0}px`;
    } while (context.measureText(value).width > max && --fitted > 18);
    context.fillStyle = fill;
    context.textAlign = align;
    context.fillText(value, x, y);
  };
  const box = ({ x, y, w, h }: Box, fill: string, radius = RADIUS) => {
    context.fillStyle = fill;
    context.beginPath();
    context.roundRect(x, y, w, h, radius);
    context.fill();
  };
  const petals = (shape: Path2D, x: number, y: number, size: number, fill: string) => {
    context.save();
    context.translate(x, y);
    context.scale(size / LOGO_VIEW.size, size / LOGO_VIEW.size);
    context.translate(-LOGO_VIEW.origin, -LOGO_VIEW.origin);
    context.fillStyle = fill;
    context.fill(shape);
    context.restore();
  };

  const picture = (art: TileArt, area: Box, { ink, accent }: Poster) => {
    const quiet = `color-mix(in oklab, ${ink} 18%, transparent)`;
    switch (art.kind) {
      case "line": {
        const [low, high] = [Math.min(...art.values), Math.max(...art.values)];
        const at = (value: number, i: number) => ({
          x: area.x + (i / Math.max(art.values.length - 1, 1)) * area.w,
          y: area.y + area.h * (0.9 - ((value - low) / Math.max(high - low, 1)) * 0.8),
        });
        context.beginPath();
        for (const [i, value] of art.values.entries()) {
          const { x, y } = at(value, i);
          context.lineTo(x, y);
        }
        context.strokeStyle = accent;
        context.lineWidth = 8;
        context.lineJoin = "round";
        context.lineCap = "round";
        context.stroke();
        return;
      }
      case "days": {
        const weeks = Math.ceil((art.offset + art.days.length) / 7);
        const step = Math.min(area.w / weeks, area.h / 7);
        const [left, top] = [area.x + area.w - weeks * step, area.y + (area.h - step * 7) / 2];
        for (const [i, purchases] of art.days.entries()) {
          const [week, day] = [Math.floor((art.offset + i) / 7), (art.offset + i) % 7];
          context.globalAlpha = purchases === 0 ? 1 : Math.min(0.45 + purchases * 0.2, 1);
          box(
            { x: left + week * step, y: top + day * step, w: step * 0.8, h: step * 0.8 },
            purchases === 0 ? quiet : day === art.row ? accent : ink,
            step * 0.2,
          );
        }
        context.globalAlpha = 1;
        return;
      }
    }
  };

  const tile = ({ poster, value, label, art }: BoardTile, area: Box) => {
    box(area, poster.ground);
    const words = art ? area.w * 0.42 - INSET : area.w - 2 * INSET;
    const size = Math.min(area.h * 0.42, 104);
    const middle = area.y + area.h / 2;
    text(value, area.x + INSET, middle + size * 0.2, { size, fill: poster.ink, max: words });
    text(label, area.x + INSET, middle + size * 0.2 + 48, {
      size: 32,
      fill: poster.ink,
      max: words,
      weight: 500,
    });
    if (art) {
      picture(
        art,
        {
          x: area.x + area.w * 0.45,
          y: area.y + INSET * 0.8,
          w: area.w * 0.55 - INSET,
          h: area.h - INSET * 1.6,
        },
        poster,
      );
    }
  };

  const hero = (content: NonNullable<Board["hero"]>, area: Box) => {
    box(area, TILE);
    const [x, inner] = [area.x + INSET, area.w - 2 * INSET];
    text(content.label, x, area.y + 72, { size: 34, fill: MUTED, max: inner, weight: 500 });
    text(content.value, x, area.y + 186, { size: 112, fill: POSTERS.months.accent, max: inner });
    text(content.note, x, area.y + 246, { size: 34, fill: INK, max: inner, weight: 500 });
    const most = Math.max(...content.months.map((month) => month.value), 1);
    const step = inner / Math.max(content.months.length, 1);
    const floor = area.y + area.h - INSET - 48;
    const room = floor - area.y - 296;
    for (const [i, { name, value }] of content.months.entries()) {
      const bar = Math.max((value / most) * room, 6);
      box(
        { x: x + i * step + 4, y: floor - bar, w: step - 8, h: bar },
        value === most ? POSTERS.months.accent : `color-mix(in oklab, ${INK} 26%, ${TILE})`,
        8,
      );
      text(name, x + (i + 0.5) * step, floor + 42, {
        size: 28,
        fill: value === most ? INK : MUTED,
        max: step,
        weight: 500,
        align: "center",
      });
    }
  };

  context.clearRect(0, 0, width, height);
  box({ x: 0, y: 0, w: width, h: height }, BOARD, 44);
  const edge = 28;
  petals(new Path2D(GOLD_PETALS), edge + 10, edge + 8, 48, POSTERS.cover.ground);
  petals(new Path2D(INK_PETALS), edge + 10, edge + 8, 48, INK);
  text(board.name, edge + 78, edge + 47, { size: 42, fill: INK, max: width / 2 });
  text(board.title, width - edge - 10, edge + 46, {
    size: 36,
    fill: MUTED,
    max: width / 2 - 80,
    weight: 500,
    align: "right",
  });

  const area = { x: edge, y: edge + 84, w: width - 2 * edge, h: height - 2 * edge - 84 };
  const heroArea = board.hero && board.tiles.length > 0 ? (tall ? 0.4 : 0.49) : board.hero ? 1 : 0;
  if (board.hero) {
    hero(board.hero, tall ? { ...area, h: area.h * heroArea } : { ...area, w: area.w * heroArea });
  }
  const gap = board.hero ? GAP : 0;
  const rest: Box = tall
    ? { ...area, y: area.y + area.h * heroArea + gap, h: area.h * (1 - heroArea) - gap }
    : { ...area, x: area.x + area.w * heroArea + gap, w: area.w * (1 - heroArea) - gap };
  const rows = rowsOf(board.tiles);
  const rowHeight = (rest.h - GAP * (rows.length - 1)) / Math.max(rows.length, 1);
  for (const [i, row] of rows.entries()) {
    const w = (rest.w - GAP * (row.length - 1)) / row.length;
    for (const [j, content] of row.entries()) {
      tile(content, {
        x: rest.x + j * (w + GAP),
        y: rest.y + i * (rowHeight + GAP),
        w,
        h: rowHeight,
      });
    }
  }
}

export const boardBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/png");
  });
