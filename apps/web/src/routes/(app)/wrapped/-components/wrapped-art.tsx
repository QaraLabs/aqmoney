import { cn } from "cn";
import { useMemo } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { packBounds, packCircles } from "#/lib/bubble-pack.ts";
import { categoryColor } from "#/lib/category.ts";
import type { Money } from "#/lib/money.ts";
import { dateOf } from "#/lib/month.ts";

import type { CardOf } from "../-lib/wrapped.ts";

// The pictures of Year Wrapped (DESIGN.md, Year Wrapped). Each draws its card's own finding, most of
// them in the petal of the logo, so four of them make the tört qulaq. They repeat what the card says
// in words, so they are hidden from screen readers.

/** Each piece comes in after the one before; the whole picture takes this long. */
const STAGGER_MS = 700;
const piece =
  "animate-in fade-in-0 zoom-in-50 fill-mode-backwards duration-300 [transform-box:fill-box] origin-center motion-reduce:animate-none";
const delay = (index: number, count: number) => ({
  animationDelay: `${Math.round((index / Math.max(count, 1)) * STAGGER_MS)}ms`,
});

const artSize = "max-h-[38dvh] w-full lg:max-h-[62dvh]";

/** One petal in a 30 by 30 box, its point at the bottom right; a quarter turn for each next one. */
const PETAL = "M30 30H15A15 15 0 1 1 30 15Z";
const CELL = 34;

/** `colors.length` petals in rows of `columns`: every two by two of them is the logo's mark. */
function Petals({ colors, columns }: { colors: readonly string[]; columns: number }) {
  const rows = Math.ceil(colors.length / columns);
  return (
    <svg aria-hidden viewBox={`0 0 ${columns * CELL} ${rows * CELL}`} className={artSize}>
      {colors.map((color, i) => {
        const [x, y] = [i % columns, Math.floor(i / columns)];
        const turn = y % 2 === 0 ? (x % 2) * 90 : 270 - (x % 2) * 90;
        return (
          <g key={i} transform={`translate(${x * CELL + 2} ${y * CELL + 2}) rotate(${turn} 15 15)`}>
            <path d={PETAL} fill={color} className={piece} style={delay(i, colors.length)} />
          </g>
        );
      })}
    </svg>
  );
}

/** The cover: the mark, over and over, in the logo's two colours. */
export function OrnamentArt() {
  const columns = 10;
  const colors = Array.from({ length: columns * columns }, (_, i) =>
    ((i % columns) + Math.floor(i / columns)) % 2 === 0 ? "var(--brand)" : "var(--foreground)",
  );
  return <Petals colors={colors} columns={columns} />;
}

/**
 * A hundred petals for the income, those kept in green. Overspent, a hundred for the spending, and
 * the ones no income covered in red.
 */
export function KeptArt({ card }: { card: CardOf<"total"> }) {
  const { income, expense, kept } = card;
  const over = kept.units < 0;
  const whole = over ? expense.units : income.units;
  if (whole <= 0) return null;
  const marked = Math.min(100, Math.round((Math.abs(kept.units) / whole) * 100));
  const mark = over ? "var(--negative)" : "var(--income)";
  return (
    <Petals
      columns={10}
      colors={Array.from({ length: 100 }, (_, i) =>
        // from the last row up, as a jar fills
        i >= 100 - marked ? mark : "var(--selected)",
      )}
    />
  );
}

/** More petals than this are too small to tell apart. */
const MAX_VISITS = 400;

/** A petal for every visit. */
export function VisitsArt({ visits }: { visits: number }) {
  const count = Math.min(visits, MAX_VISITS);
  // an even row, so the petals pair up into marks
  const columns = Math.max(2, Math.ceil(Math.sqrt(count) / 2) * 2);
  return (
    <Petals
      columns={columns}
      colors={Array.from({ length: count }, (_, i) =>
        i === count - 1 ? "var(--brand)" : "var(--foreground)",
      )}
    />
  );
}

/** The year's categories as circles by what was spent on them, the biggest in its full colour. */
export function CategoriesArt({ card, ledger }: { card: CardOf<"category">; ledger: Ledger }) {
  const { circles, box } = useMemo(() => {
    const circles = packCircles(
      card.largest.map(({ total }) => Math.sqrt(total.units / card.total.units) * 100),
      { gap: 5, stretch: 1.1 },
    );
    return { circles, box: packBounds(circles) };
  }, [card]);
  const [width, height] = [box.maxX - box.minX, box.maxY - box.minY];
  const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
  return (
    <div
      aria-hidden
      className="relative [--art-height:38dvh] lg:[--art-height:62dvh]"
      // as wide as fits while the height does too, so the circles stay round
      style={{
        aspectRatio: `${width} / ${height}`,
        width: `min(100%, calc(var(--art-height) * ${width / height}))`,
      }}
    >
      {circles.map(({ index, x, y, r }) => {
        const tag = card.largest[index]?.tag;
        if (!tag) return null;
        const color = categoryColor(tag, ledger.tagsById);
        return (
          <span
            key={tag.id}
            className={cn(
              piece,
              "absolute flex items-center justify-center rounded-full [&_[data-slot=icon-chip-mask]]:size-[45%] [&_svg]:size-[45%]",
              index === 0 && "text-background",
            )}
            style={{
              left: percent(x - r - box.minX, width),
              top: percent(y - r - box.minY, height),
              width: percent(2 * r, width),
              height: percent(2 * r, height),
              ...(index === 0
                ? { background: color }
                : { color, background: `color-mix(in oklab, ${color} 16%, transparent)` }),
              ...delay(index, circles.length),
            }}
          >
            <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
          </span>
        );
      })}
    </div>
  );
}

const TEETH = 14;
/** A slip torn off along its foot. */
const TORN = `polygon(0 0, 100% 0, 100% calc(100% - 10px), ${Array.from(
  { length: TEETH * 2 },
  (_, i) =>
    `${(100 - ((i + 1) / (TEETH * 2)) * 100).toFixed(2)}% ${i % 2 === 0 ? "100%" : "calc(100% - 10px)"}`,
).join(", ")})`;

/** Bars of a made-up barcode, in px. */
const BARCODE = Array.from({ length: 34 }, (_, i) => [2, 1, 4, 1, 3, 2, 1, 5][(i * 5) % 8]);

/** The largest purchase on its receipt. */
export function ReceiptArt({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="mx-auto flex w-full max-w-sm -rotate-3 animate-in flex-col gap-5 bg-popover px-6 pt-6 pb-10 sm:px-8 sm:pt-8 text-popover-foreground duration-500 fade-in-0 slide-in-from-top-10 motion-reduce:animate-none"
      style={{ clipPath: TORN }}
    >
      {children}
      <div aria-hidden className="flex h-12 items-stretch justify-between opacity-80">
        {BARCODE.map((width, i) => (
          <span key={i} className="bg-foreground" style={{ width }} />
        ))}
      </div>
    </div>
  );
}

/** What was spent in each month: the busiest solid, the quietest an outline. */
export function MonthsArt({ card }: { card: CardOf<"months"> }) {
  const { all, busiest, quietest } = card;
  return (
    <div aria-hidden className="flex h-[34dvh] w-full items-end gap-1.5 sm:gap-2 lg:h-[56dvh]">
      {all.map(({ month, total }, i) => (
        <span
          key={month}
          className={cn(
            "min-h-1 flex-1 animate-in rounded-lg duration-500 fade-in-0 fill-mode-backwards slide-in-from-bottom-10 motion-reduce:animate-none",
            month === busiest.month
              ? "bg-foreground"
              : month === quietest.month
                ? "border-2 border-foreground"
                : "bg-selected",
          )}
          style={{
            height: `${Math.max(0, (total.units / busiest.total.units) * 100)}%`,
            ...delay(i, all.length),
          }}
        />
      ))}
    </div>
  );
}

const DAY = 14;

/**
 * Every day of the year, Monday at the top, in two halves so a day can be seen on a phone: darker
 * with more purchases, the favourite weekday in ink, the longest quiet run ringed in gold.
 */
export function DaysArt({ card }: { card: CardOf<"habits"> }) {
  const { days, quiet, weekday } = card;
  const favourite = dateOf(weekday).getDay();
  const offset = (dateOf(days[0]?.date ?? weekday).getDay() + 6) % 7;
  const weeks = Math.ceil((offset + 366) / 7);
  const half = Math.ceil(weeks / 2);
  return (
    <svg aria-hidden viewBox={`0 0 ${half * DAY} ${15 * DAY}`} className={artSize}>
      {days.map(({ date, purchases }, i) => {
        const week = Math.floor((offset + i) / 7);
        const inRun = quiet !== null && date >= quiet.from && date <= quiet.to;
        const own = dateOf(date).getDay() === favourite;
        return (
          <rect
            key={date}
            x={(week % half) * DAY + 1.5}
            y={(((offset + i) % 7) + (week < half ? 0 : 8)) * DAY + 1.5}
            width={DAY - 3}
            height={DAY - 3}
            rx={3}
            fill={purchases === 0 ? "var(--selected)" : "var(--foreground)"}
            fillOpacity={purchases === 0 ? 0.6 : own ? 1 : Math.min(0.15 + purchases * 0.1, 0.45)}
            stroke={inRun ? "var(--brand)" : "none"}
            strokeWidth={2}
            className={piece}
            style={delay(week, weeks)}
          />
        );
      })}
    </svg>
  );
}

/** Net worth over the year, across the whole foot of the screen. */
export function WorthArt({ path, grew }: { path: readonly Money[]; grew: boolean }) {
  const values = path.map((money) => money.units);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const points = values.map((value, i) => [
    (i / Math.max(values.length - 1, 1)) * 100,
    // room over the line and under it
    90 - ((value - low) / Math.max(high - low, 1)) * 80,
  ]);
  const line = points.map(([x = 0, y = 0], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join("");
  const color = grew ? "var(--income)" : "var(--negative)";
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-x-0 bottom-0 h-[46dvh] w-full animate-in duration-700 fade-in-0 slide-in-from-bottom-16 motion-reduce:animate-none"
    >
      <path d={`${line}L100 100L0 100Z`} fill={color} fillOpacity={0.16} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={3}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
