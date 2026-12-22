import { GOLD_PETALS, INK_PETALS, LOGO_VIEW } from "#/components/logo.tsx";

// The summary card as a picture to keep or share, drawn on a canvas in this browser: nothing is
// uploaded. It takes the colours of the theme on screen.

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 96;
const MARKS = 9;
const FONT = '"Inter Variable", system-ui, sans-serif';

export interface SummaryRow {
  readonly label: string;
  /** As it is written, dots for a hidden amount. */
  readonly value: string;
}

export async function drawSummary(title: string, rows: readonly SummaryRow[]): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  const theme = getComputedStyle(document.documentElement);
  const colour = (token: string) => theme.getPropertyValue(token).trim();

  /** Draws one line, smaller when it would not fit. */
  const line = (text: string, y: number, size: number, weight: number, fill: string) => {
    let fitted = size;
    do context.font = `${weight} ${fitted}px ${FONT}`;
    while (context.measureText(text).width > WIDTH - 2 * MARGIN && --fitted > 16);
    context.fillStyle = fill;
    context.fillText(text, MARGIN, y);
  };

  context.fillStyle = colour("--background");
  context.fillRect(0, 0, WIDTH, HEIGHT);
  line(title, MARGIN + 56, 60, 600, colour("--on-surface"));

  const top = MARGIN + 150;
  const step = (HEIGHT - top - MARGIN - 120) / Math.max(rows.length, 1);
  for (const [i, { label, value }] of rows.entries()) {
    line(label, top + i * step + 34, 30, 400, colour("--on-surface-variant"));
    line(value, top + i * step + 94, 54, 600, colour("--on-surface"));
  }

  // a band of the mark along the foot, as on the cover
  const mark = (WIDTH - 2 * MARGIN) / (MARKS + (MARKS - 1) * 0.12);
  const petals = (path: Path2D, fill: string) => {
    context.fillStyle = fill;
    context.fill(path);
  };
  for (let i = 0; i < MARKS; i++) {
    context.save();
    context.translate(MARGIN + i * mark * 1.12, HEIGHT - MARGIN - mark);
    context.scale(mark / LOGO_VIEW.size, mark / LOGO_VIEW.size);
    context.translate(-LOGO_VIEW.origin, -LOGO_VIEW.origin);
    petals(new Path2D(GOLD_PETALS), colour("--brand"));
    petals(new Path2D(INK_PETALS), colour("--on-surface"));
    context.restore();
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/png"),
  );
}
