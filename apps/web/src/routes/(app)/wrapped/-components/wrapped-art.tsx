import { cn } from "cn";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { GOLD_PETALS, INK_PETALS } from "#/components/logo.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { ratio } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { mondayFirst } from "../-lib/wrapped.ts";
import type { BloomMonth, CardOf } from "../-lib/wrapped.ts";

// The pictures of Year Wrapped (DESIGN.md, Year Wrapped). Each draws its card's own finding across
// the screen under the words: money in banknotes and coins, visits in the logo's petals, the days as
// a city. They repeat what the card says in words, so they are hidden from screen readers.

/** Each piece comes in after the one before; the whole picture takes this long. */
const STAGGER_MS = 800;
const delay = (index: number, count: number) => ({
  animationDelay: `${Math.round((index / Math.max(count, 1)) * STAGGER_MS)}ms`,
});
const rise = "animate-poster-rise motion-reduce:animate-none";
const pop =
  "animate-in fade-in-0 zoom-in-50 fill-mode-backwards duration-300 [transform-box:fill-box] origin-center motion-reduce:animate-none";

/** What the smaller petals shrink towards: near the tip, and a rim still shows all around. */
const HEART = 22;
const PETAL_LAYERS = [1, 0.74, 0.48, 0.24];
const PETAL_COLORS = [
  ["var(--foreground)", "var(--background)", "var(--poster-accent)", "#fbf2e2"],
  ["var(--poster-accent)", "#fbf2e2", "var(--foreground)", "var(--background)"],
];

/** The cover: the mark, a smaller petal in each of its own, whole in the room under the sentence. */
export function CoverArt() {
  return (
    <svg aria-hidden viewBox="16 16 68 68" preserveAspectRatio="xMaxYMax" className="size-full">
      <g className="origin-center animate-poster-unfold [transform-box:fill-box] motion-reduce:animate-none">
        {[0, 1, 2, 3].map((turn) => (
          <g key={turn} transform={`rotate(${turn * 90} 50 50) translate(16 16)`}>
            {PETAL_LAYERS.map((scale, i) => (
              <path
                key={scale}
                d={PETAL}
                fill={PETAL_COLORS[turn % 2]?.[i]}
                transform={`translate(${HEART * (1 - scale)} ${HEART * (1 - scale)}) scale(${scale})`}
              />
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}

const NOTE = { width: 260, height: 118, edge: 6 };

interface NoteColors {
  readonly paper: string;
  readonly edge: string;
  readonly ink: string;
}

const NOTES = {
  earned: { paper: "#a8e2c1", edge: "#79c69b", ink: "#1c5b3d" },
  spent: { paper: "#efe5cf", edge: "#cfc1a0", ink: "#5d4f33" },
  kept: { paper: "#f0c75f", edge: "#c79a35", ink: "#5f430c" },
} satisfies Record<string, NoteColors>;

/** A pile of `count` banknotes, the mark on the top one. */
function Banknotes({ count, colors }: { count: number; colors: NoteColors }) {
  const { width, height } = NOTE;
  // a phone's narrow piles take thicker notes, to stand as tall
  const edge = useMediaQuery("(min-width: 1024px)") ? NOTE.edge : NOTE.edge * 2.6;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height + count * edge}`}
      className="w-full max-w-[min(40dvh,calc(70dvh-17rem))]"
    >
      {Array.from({ length: count }, (_, i) => (
        <rect
          key={i}
          x={(i * 5) % 3}
          y={height + (count - i - 2) * edge}
          width={width - 3}
          height={edge * 2}
          rx={3}
          fill={i % 2 === 0 ? colors.edge : colors.paper}
          className={pop}
          style={delay(i, count)}
        />
      ))}
      <g className={pop} style={delay(count, count)}>
        <rect width={width} height={height} rx={6} fill={colors.paper} />
        <rect
          x={9}
          y={9}
          width={width - 18}
          height={height - 18}
          rx={4}
          fill="none"
          stroke={colors.ink}
          strokeOpacity={0.5}
          strokeWidth={2}
        />
        <circle cx={width / 2} cy={height / 2} r={39} fill={colors.ink} fillOpacity={0.14} />
        <g
          transform={`translate(${width / 2 - 26} ${height / 2 - 26}) scale(${52 / 68}) translate(-16 -16)`}
        >
          <path d={GOLD_PETALS} fill={colors.ink} />
          <path d={INK_PETALS} fill={colors.ink} fillOpacity={0.55} />
        </g>
        {[34, width - 34].map((x) => (
          <circle
            key={x}
            cx={x}
            cy={height / 2}
            r={9}
            fill="none"
            stroke={colors.ink}
            strokeOpacity={0.5}
            strokeWidth={2}
          />
        ))}
      </g>
    </svg>
  );
}

/** The most notes a pile has. */
const NOTES_IN_PILE = 34;

/** What was earned, spent and kept, each a pile of notes as tall as it is large. */
export function PilesArt({
  piles,
}: {
  piles: ReadonlyArray<{
    id: keyof typeof NOTES;
    money: Money;
    value: React.ReactNode;
    label: string;
  }>;
}) {
  const most = Math.max(...piles.map(({ money }) => money.units), 1);
  return (
    <div className="grid size-full auto-cols-fr grid-flow-col items-end gap-4 sm:gap-10 lg:gap-16">
      {piles.map(({ id, money, value, label }) => (
        <div key={id} className="flex min-w-0 flex-col gap-2">
          <span className="font-semibold whitespace-nowrap tabular-nums max-sm:text-[13px] sm:type-headline">
            {value}
          </span>
          <Banknotes
            count={Math.max(1, Math.round((money.units / most) * NOTES_IN_PILE))}
            colors={NOTES[id]}
          />
          <span className="border-t border-input pt-2 font-medium text-muted-foreground">
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The year's spending as one block split between its categories, the biggest first. */
export function CategoriesArt({
  card,
  ledger,
  locale,
}: {
  card: CardOf<"category">;
  ledger: Ledger;
  locale: string;
}) {
  const whole = card.total.units / card.share;
  const listed = card.largest.reduce((sum, { total }) => sum + total.units, 0);
  const rest = whole - listed;
  return (
    <div
      aria-hidden
      className="flex size-full gap-1.5 [--category-l-max:0.82] [--category-l-min:0.7] max-lg:flex-col"
    >
      {card.largest.map(({ tag, total }, i) => {
        const share = ratio(total, { ...total, units: whole }) ?? 0;
        return (
          <div
            key={tag.id}
            className={cn(
              rise,
              "flex min-h-0 min-w-0 overflow-hidden rounded-lg lg:flex-col lg:justify-between lg:rounded-2xl",
              // a sliver has room for its colour only
              share >= 0.04 && "p-2 max-lg:items-center max-lg:gap-3 max-lg:px-4 lg:p-5",
            )}
            style={{
              flex: `${share} 1 0`,
              background: categoryColor(tag, ledger.tagsById),
              ...delay(i, card.largest.length),
            }}
          >
            {share >= 0.04 && (
              <span className="flex [&_svg]:size-5 lg:[&_svg]:size-[clamp(20px,2.6vw,40px)]">
                <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
              </span>
            )}
            {share >= 0.09 && (
              <span className="flex min-w-0 max-lg:flex-1 max-lg:items-baseline max-lg:justify-between lg:flex-col">
                <span className="truncate font-medium">{tag.title}</span>
                <span className={cn("font-semibold tabular-nums", i === 0 && "type-headline")}>
                  {formatPercent(share, locale)}
                </span>
              </span>
            )}
          </div>
        );
      })}
      {rest > 0 && (
        <div
          className="rounded-lg bg-secondary lg:rounded-2xl"
          style={{ flex: `${rest / whole} 1 0` }}
        />
      )}
    </div>
  );
}

export const BLOOM = { reach: 150, heart: 9, label: 17, spent: "#80498f", over: "#ff6b57" };

/** The logo's petal drawn to any length: from its point at the middle up to a round end. */
function petal(length: number): string {
  // twelve of them share the turn, less a gap between two
  const half = (Math.PI / 12) * 0.92;
  const radius = (length * Math.sin(half)) / (1 + Math.sin(half));
  const side = (length - radius) * Math.cos(half);
  const [x, y] = [side * Math.sin(half), -BLOOM.heart - side * Math.cos(half)];
  return `M0 ${-BLOOM.heart}L${-x} ${y}A${radius} ${radius} 0 1 1 ${x} ${y}Z`;
}

/**
 * The year as a flower, January at the top: a petal as long as what the month earned, what it spent in purple
 * inside it. Where more was spent than earned the petal is that long and red, with what was earned inside.
 */
export function BloomArt({
  months,
  monthName,
}: {
  months: ReadonlyArray<BloomMonth>;
  monthName: (month: BloomMonth["month"]) => string;
}) {
  const { reach, heart, label } = BLOOM;
  const most = Math.max(...months.flatMap((m) => [m.income.units, m.expense.units]), 1);
  const size = reach + heart + label * 1.6;
  return (
    <svg
      aria-hidden
      viewBox={`${-size} ${-size} ${size * 2} ${size * 2}`}
      preserveAspectRatio="xMaxYMax"
      className="size-full overflow-visible lg:absolute lg:right-16 lg:bottom-28 lg:size-[min(68dvh,46vw)]"
    >
      {months.map(({ month, income, expense }, i) => {
        const over = expense.units > income.units;
        const [outer, inner] = [income.units, expense.units]
          .sort((a, b) => b - a)
          .map((units) => (Math.max(units, 0) / most) * reach);
        const at = heart + (outer ?? 0) + label;
        const angle = (i / 12) * Math.PI * 2;
        return (
          <g key={month}>
            <g transform={`rotate(${i * 30})`}>
              {outer ? (
                <g
                  className="origin-bottom animate-poster-petal [transform-box:fill-box] motion-reduce:animate-none"
                  style={delay(i, 12)}
                >
                  <path d={petal(outer)} fill={over ? BLOOM.over : "var(--poster-accent)"} />
                  {inner ? <path d={petal(inner)} fill={BLOOM.spent} /> : null}
                </g>
              ) : (
                <circle cy={-heart - 4} r={2.5} fill="var(--foreground)" fillOpacity={0.4} />
              )}
            </g>
            {outer ? (
              <text
                x={Math.sin(angle) * at}
                y={-Math.cos(angle) * at}
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--foreground)"
                fillOpacity={0.72}
                className="text-[9px] font-medium"
              >
                {monthName(month)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** One petal in a 30 by 30 box, its point at the bottom right; a quarter turn for each next one. */
const PETAL = "M30 30H15A15 15 0 1 1 30 15Z";
const CELL = 34;
/** More petals than this are too small to tell apart. */
const MAX_VISITS = 400;

/** A petal for every visit; four of them make the mark. */
export function VisitsArt({ visits }: { visits: number }) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const count = Math.min(visits, MAX_VISITS);
  // as wide as the room under the words, in an even row, so the petals pair up into marks
  const columns = Math.max(4, Math.ceil(Math.sqrt(count * (wide ? 3.2 : 0.9)) / 2) * 2);
  const rows = Math.ceil(count / columns);
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${columns * CELL} ${rows * CELL}`}
      preserveAspectRatio="xMinYMax meet"
      className="size-full"
    >
      {Array.from({ length: count }, (_, i) => {
        const [x, y] = [i % columns, Math.floor(i / columns)];
        const turn = y % 2 === 0 ? (x % 2) * 90 : 270 - (x % 2) * 90;
        return (
          <g key={i} transform={`translate(${x * CELL + 2} ${y * CELL + 2}) rotate(${turn} 15 15)`}>
            <path
              d={PETAL}
              fill={(x + y) % 2 === 0 ? "var(--poster-accent)" : "var(--foreground)"}
              className={pop}
              style={delay(i, count)}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** A tag with its corners cut and a hole for the string. */
const TAG = "polygon(24% 0, 76% 0, 100% 20%, 100% 100%, 0 100%, 0 20%)";
/** More tags than this say nothing more. */
const MAX_TAGS = 72;

/** The largest purchase on its price tag, and beside it the ordinary ones it is worth. */
export function TagArt({ times, children }: { times: number; children: React.ReactNode }) {
  return (
    <div className="flex size-full items-end justify-between gap-10 max-lg:justify-center">
      <div aria-hidden className="flex max-w-[38%] flex-wrap content-end gap-2.5 max-lg:hidden">
        {times > 1 &&
          Array.from({ length: Math.min(times, MAX_TAGS) }, (_, i) => (
            <span
              key={i}
              className={cn(pop, "h-11 w-8 bg-(--poster-accent) opacity-70")}
              style={{ clipPath: TAG, ...delay(i, Math.min(times, MAX_TAGS)) }}
            />
          ))}
      </div>
      <div className="relative w-[min(25rem,86%)] origin-[50%_-60dvh] animate-poster-swing motion-reduce:rotate-3 motion-reduce:animate-none lg:mr-[4vw] lg:mb-[4dvh]">
        <span
          aria-hidden
          className="absolute bottom-[calc(100%-2.75rem)] left-1/2 h-dvh w-0.5 bg-foreground/60 max-lg:h-[32dvh] max-lg:bg-transparent max-lg:bg-linear-to-t max-lg:from-foreground/60"
        />
        <div
          className="flex flex-col gap-5 bg-foreground px-8 pt-7 pb-8 text-background lg:pb-10"
          style={{ clipPath: TAG }}
        >
          <span aria-hidden className="mx-auto size-7 rounded-full bg-background" />
          {children}
        </div>
      </div>
    </div>
  );
}

const COIN = { width: 104, step: 120, rim: 13, face: 30 };

/** The round amount one coin stands for, so the tallest pile has from 14 to 36. */
export function coinWorth(most: number): number {
  const rough = most / 36;
  const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return power * ([1, 2, 5].find((step) => step * power >= rough) ?? 10);
}

/** What each month cost, in coins of `worth`: the busiest in gold, the quietest in outline. */
export function CoinsArt({
  card,
  worth,
  monthName,
}: {
  card: CardOf<"months">;
  worth: number;
  monthName: (month: CardOf<"months">["busiest"]["month"], wide: boolean) => string;
}) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const { all, busiest, quietest } = card;
  const { width, step, face } = COIN;
  // a phone's narrow piles take thicker coins, to stand as tall
  const rim = wide ? COIN.rim : COIN.rim * 3;
  const label = wide ? 18 : 44;
  const coinsOf = (units: number) => (units > 0 ? Math.max(1, Math.round(units / worth)) : 0);
  const floor = coinsOf(busiest.total.units) * rim + face / 2 + 1;
  const [rx, ry] = [width / 2 - 2, face / 2];
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${all.length * step - (step - width)} ${floor + ry + label * 1.8}`}
      preserveAspectRatio="xMidYMax meet"
      className="size-full"
    >
      {all.map(({ month, total }, at) => {
        const count = coinsOf(total.units);
        const top = month === busiest.month;
        const low = month === quietest.month;
        const color = top
          ? "var(--poster-accent)"
          : low
            ? "var(--foreground)"
            : shade("var(--foreground)", 42);
        return (
          <g key={month} transform={`translate(${at * step} 0)`}>
            {Array.from({ length: count }, (_, i) => {
              const y = floor - (i + 1) * rim;
              return (
                <g
                  key={i}
                  className={pop}
                  style={delay(i, 36)}
                  stroke={low ? color : "var(--background)"}
                  strokeWidth={2}
                >
                  <path
                    d={`M2 ${y}V${y + rim}A${rx} ${ry} 0 0 0 ${width - 2} ${y + rim}V${y}`}
                    fill={low ? "var(--background)" : shade(color, 72)}
                  />
                  <ellipse
                    cx={width / 2}
                    cy={y}
                    rx={rx}
                    ry={ry}
                    fill={low ? "var(--background)" : color}
                  />
                </g>
              );
            })}
            <text
              x={width / 2}
              y={floor + ry + label * 1.4}
              textAnchor="middle"
              fontSize={label}
              fontWeight={500}
              fill={top || low ? color : "var(--muted-foreground)"}
            >
              {monthName(month, wide)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const BLOCK = { width: 17, step: 20, dx: 8, dy: 9, tallest: 300 };

/** The year's days as a city: a street for each weekday, a tower as tall as the day's purchases. */
function City({
  days,
  offset,
  favourite,
  most,
}: {
  days: CardOf<"habits">["days"];
  /** How many days of the first week come before the first of these. */
  offset: number;
  /** The weekday in front, Monday 0. */
  favourite: number;
  most: number;
}) {
  const { width, step, dx, dy, tallest } = BLOCK;
  const weeks = Math.ceil((offset + days.length) / 7);
  const towers = days
    .map(({ date, purchases }, i) => {
      const weekday = (offset + i) % 7;
      // the favourite's street is the one in front, the others behind it in their order
      const street = (weekday - favourite + 7) % 7;
      return { date, purchases, week: Math.floor((offset + i) / 7), street };
    })
    .sort((a, b) => b.street - a.street || a.week - b.week);
  const box = { width: weeks * step + 7 * dx, height: tallest + 8 * dy };
  return (
    <svg
      viewBox={`0 0 ${box.width} ${box.height}`}
      preserveAspectRatio="xMidYMax meet"
      className="min-h-0 w-full flex-1"
    >
      {towers.map(({ date, purchases, week, street }) => {
        const x = week * step + street * dx;
        const floor = box.height - 1 - street * dy;
        const height = purchases === 0 ? 0 : Math.max((purchases / most) * tallest, 8);
        const y = floor - height;
        const color = street === 0 ? "var(--poster-accent)" : "var(--foreground)";
        const roof = `M${x} ${y}l${dx} ${-dy}h${width}l${-dx} ${dy}Z`;
        if (height === 0) {
          return <path key={date} d={roof} fill="var(--foreground)" fillOpacity={0.12} />;
        }
        return (
          <g key={date} className={rise} style={delay(week, weeks)}>
            <path d={`M${x} ${y}h${width}V${floor}h${-width}Z`} fill={shade(color, 78)} />
            <path
              d={`M${x + width} ${y}l${dx} ${-dy}V${floor - dy}l${-dx} ${dy}Z`}
              fill={shade(color, 55)}
            />
            <path d={roof} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

const shade = (color: string, share: number) =>
  `color-mix(in oklab, ${color} ${share}%, var(--background))`;

export function CityArt({ card }: { card: CardOf<"habits"> }) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const { days, weekday } = card;
  const offset = mondayFirst(days[0]?.date ?? weekday);
  const shared = {
    favourite: mondayFirst(weekday),
    most: Math.max(...days.map((day) => day.purchases), 1),
  };
  // on a phone half a year is as much as can be told apart
  const half = 26 * 7 - offset;
  return (
    <div aria-hidden className="flex size-full flex-col gap-2">
      {wide ? (
        <City days={days} offset={offset} {...shared} />
      ) : (
        <>
          <City days={days.slice(0, half)} offset={offset} {...shared} />
          {days.length > half && <City days={days.slice(half)} offset={0} {...shared} />}
        </>
      )}
    </div>
  );
}

/** Net worth over the year as a ridge across the whole foot of the screen, the sun over its end. */
export function RidgeArt({ path }: { path: ReadonlyArray<Money> }) {
  const values = path.map((money) => money.units);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const points = values.map((value, i) => ({
    x: (i / Math.max(values.length - 1, 1)) * 100,
    y: 82 - ((value - low) / Math.max(high - low, 1)) * 66,
  }));
  // level at every month's end, so the curve never passes a value it did not have
  const curve = points
    .map(({ x, y }, i) => {
      const before = points[i - 1];
      if (!before) {
        return `M${x} ${y}`;
      }
      const middle = (before.x + x) / 2;
      return `C${middle} ${before.y} ${middle} ${y} ${x} ${y}`;
    })
    .join("");
  const end = points.at(-1);
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-[62dvh] animate-in duration-700 fade-in-0 slide-in-from-bottom-16 motion-reduce:animate-none"
    >
      <span
        className="absolute size-[22vmin] -translate-y-3/4 rounded-full bg-[#f0b43c]"
        style={{ right: "6vw", top: `${end?.y ?? 0}%` }}
      />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id="wrapped-ridge">
            <stop offset="0" stopColor="#3b1c8f" />
            <stop offset="0.45" stopColor="#6b2bd0" />
            <stop offset="0.75" stopColor="#c8402f" />
            <stop offset="1" stopColor="#ee8b34" />
          </linearGradient>
        </defs>
        <path d={`${curve}L100 100L0 100Z`} fill="url(#wrapped-ridge)" />
      </svg>
    </div>
  );
}
