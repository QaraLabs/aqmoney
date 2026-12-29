import { cn } from "cn";
import { useState } from "react";
import { IoFootsteps, IoMusicalNotes, IoPhonePortrait } from "react-icons/io5";
import type { IconType } from "react-icons";

import { IconChip } from "#/components/icon-chip.tsx";
import {
  fromUnits,
  money,
  negate,
  ratio,
  shareOf,
  subtractMoney,
  sumMoney,
} from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { KZT, tenge } from "../-lib/landing-demo.ts";
import { band, WIDTH } from "../-lib/landing-streams.ts";
import { Column, Words } from "./landing-parts.tsx";
import { AHEAD, dayOfMonth, DAYS, TODAY } from "./landing-plans.tsx";

// Safe to spend (DESIGN.md, Landing), day by day through a month. The height is the month's pay, which
// comes in on the 1st. What is spent, planned and wanted takes its part of it from below on the day it
// leaves, and what is left above it is free. Every band is as thick as its amount.

const INCOME = money(766_958, KZT);
/** What was spent on each day up to today: the rent with the pay, and nothing on some days. */
const SPENDING = [
  192_340, 3890, 0, 9460, 68_200, 5320, 1119, 0, 8176, 2350, 0, 14_900, 84_300, 23_456, 6514, 0,
  47_218, 13_173,
].map((amount) => money(amount, KZT));

const add = (...amounts: ReadonlyArray<Money>) => sumMoney(KZT, amounts);
const SPENT = add(...SPENDING);
const PLANNED = add(...AHEAD.map(({ amount }) => money(amount, KZT)));
const FREE = subtractMoney(INCOME, add(SPENT, PLANNED));
const DAYS_LEFT = DAYS - TODAY + 1;

interface Wish {
  readonly name: () => string;
  readonly icon: IconType;
  readonly color: string;
  readonly price: Money;
}

const SNEAKERS: Wish = {
  name: m.landing_afford_sneakers,
  icon: IoFootsteps,
  color: "var(--land-ember)",
  price: money(45_000, KZT),
};
const WISHES: ReadonlyArray<Wish> = [
  {
    name: m.landing_afford_concert,
    icon: IoMusicalNotes,
    color: "var(--flow-2)",
    price: money(18_000, KZT),
  },
  SNEAKERS,
  {
    name: m.landing_afford_phone,
    icon: IoPhonePortrait,
    color: "var(--flow-4)",
    price: money(320_000, KZT),
  },
];

/** The income's thickness, the room over it, and the picture's whole height. */
const THICK = 420;
const TOP = 60;
const HEIGHT = TOP + THICK;
const thickness = (value: Money) => (ratio(value, INCOME) ?? 0) * THICK;
const height = (value: Money) => HEIGHT - thickness(value);

/** The month's days with what has been spent and been paid of the plans by the end of each. */
const MONTH = Array.from({ length: DAYS }, (_, i) => {
  const day = i + 1;
  const spent = add(...SPENDING.slice(0, day));
  const paid = add(...AHEAD.flatMap((plan) => (plan.day <= day ? [money(plan.amount, KZT)] : [])));
  return { day, spent: height(spent), paid: height(add(spent, paid)) };
});
const FLOOR = MONTH.map(() => HEIGHT);
const BRIM = MONTH.map(() => TOP);
const SPENT_PATH = band(
  MONTH.map(({ spent }) => spent),
  FLOOR,
);
const PLANNED_PATH = band(
  MONTH.map(({ paid }) => paid),
  MONTH.map(({ spent }) => spent),
);

/** The month with `price` spent today as well, `over` being what there is no money for. */
function withWish(price: Money) {
  const free = subtractMoney(FREE, price);
  const covered = free.units < 0 ? FREE : price;
  const wanted = MONTH.map(({ day, paid }) => (day < TODAY ? paid : paid - thickness(price)));
  const within = wanted.map((y) => Math.max(TOP, y));
  return {
    free,
    covered,
    over: band(
      wanted.map((y) => Math.min(TOP, y)),
      BRIM,
    ),
    freeBand: band(BRIM, within),
    wish: band(
      within,
      MONTH.map(({ paid }) => paid),
    ),
  };
}

const eased = "transition-[d,fill] duration-400 ease-out motion-reduce:transition-none";

export function LandingAfford() {
  const [wish, setWish] = useState<Wish | null>(SNEAKERS);
  const price = wish?.price ?? money(0, KZT);
  const { free, covered, ...paths } = withWish(price);
  const short = free.units < 0;
  const until = dayOfMonth(DAYS);
  // the middles of the bands at the month's end, where their names stand
  const taken = add(SPENT, PLANNED);
  const middle = (from: Money, amount: Money) => height(from) - thickness(amount) / 2;

  return (
    <div className="flex flex-col gap-10">
      <Column className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-8">
          <Words title={m.landing_afford_title()} text={m.landing_afford_text()} />
          <div className="-ml-1.5 flex flex-wrap gap-2">
            {WISHES.map((option) => {
              const Icon = option.icon;
              return (
                <button
                  key={option.price.units}
                  type="button"
                  aria-pressed={option === wish}
                  onClick={() => setWish(option === wish ? null : option)}
                  className="flex cursor-pointer items-center gap-3 rounded-full p-1.5 pr-5 text-left transition-colors outline-none hover:bg-surface-raised focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-selected"
                >
                  <IconChip color={option.color} className="text-brand-foreground">
                    <Icon />
                  </IconChip>
                  <span className="flex flex-col whitespace-nowrap">
                    <span className="type-title">{option.name()}</span>
                    <span className="type-label text-muted-foreground tabular-nums">
                      {tenge(option.price)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div aria-live="polite" className="flex min-h-22 flex-col gap-1 lg:text-right">
          <span className="type-body text-muted-foreground">
            {short ? m.plan_safe_short({ date: until }) : m.plan_safe_until({ date: until })}
          </span>
          <span className={cn("type-headline tabular-nums", short && "text-negative")}>
            {tenge(free)}
          </span>
          {!short && (
            <span className="type-body text-muted-foreground tabular-nums">
              {m.plan_safe_per_day({
                amount: tenge(money(Math.floor(fromUnits(shareOf(free.units, 1, DAYS_LEFT))), KZT)),
              })}
            </span>
          )}
        </div>
      </Column>

      <div className="flex flex-col gap-3">
        <div className="relative h-92 sm:h-120">
          <svg
            aria-hidden
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
          >
            <path d={paths.freeBand} className={cn("fill-(--flow-1)", eased)} />
            <path d={SPENT_PATH} className="fill-(--land-deep)" />
            <path d={PLANNED_PATH} className="fill-(--flow-3)" />
            <path d={paths.wish} fill={wish?.color ?? "var(--flow-1)"} className={eased} />
            <path d={paths.over} className={cn("fill-negative", eased)} />
          </svg>
          <Label
            at={middle(money(0, KZT), SPENT)}
            name={m.plan_budget_spent()}
            amount={SPENT}
            className="text-white"
          />
          <Label at={middle(SPENT, PLANNED)} name={m.landing_afford_planned()} amount={PLANNED} />
          {/* a thinner band has no room for its name */}
          {wish && thickness(price) > 22 && (
            <Label
              at={middle(taken, covered)}
              name={wish.name()}
              amount={covered}
              className="text-brand-foreground"
            />
          )}
          {!short && (
            <Label
              at={middle(add(taken, price), free)}
              name={m.landing_afford_left()}
              amount={free}
            />
          )}
          {short && (
            <Label
              at={middle(INCOME, negate(free))}
              name={m.landing_afford_short()}
              amount={negate(free)}
              className="text-surface"
            />
          )}
        </div>
        <Days />
      </div>
    </div>
  );
}

/** A band's name and amount, on its end. */
function Label({
  at,
  name,
  amount,
  className,
}: {
  at: number;
  name: string;
  amount: Money;
  className?: string;
}) {
  return (
    <Column
      className={cn(
        "pointer-events-none absolute inset-x-0 flex -translate-y-1/2 justify-end gap-2 type-label text-brand-foreground sm:type-title",
        className,
      )}
      style={{ top: `${(at / HEIGHT) * 100}%` }}
    >
      <span>{name}</span>
      <span className="tabular-nums max-sm:hidden">{tenge(amount)}</span>
    </Column>
  );
}

/** Where in the month the picture is. */
function Days() {
  return (
    <div className="relative type-label font-normal text-muted-foreground">
      <Column className="flex justify-between">
        <span>{dayOfMonth(1)}</span>
        <span>{dayOfMonth(DAYS)}</span>
      </Column>
      <span
        className="absolute top-0 -translate-x-1/2 text-foreground"
        style={{ left: `${((TODAY - 1) / (DAYS - 1)) * 100}%` }}
      >
        {m.overview_today()}
      </span>
    </div>
  );
}
