import { cn } from "cn";
import { useState } from "react";
import { IoAirplane } from "react-icons/io5";

import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { money, ratio, sumMoney } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import {
  FOOD,
  HEALTH,
  HOME,
  KZT,
  SHOPPING,
  tenge,
  TRANSPORT,
  TRAVEL,
} from "../-lib/landing-demo.ts";
import type { Category } from "../-lib/landing-demo.ts";
import { Column, Words } from "./landing-parts.tsx";

// A year of expenses by month (DESIGN.md, Landing). Each month is a pillar of its categories, always in
// the same order, so what one month has and the others do not stands out on top of it. One month is
// open and says what it was spent on; pressing another opens that one.

const FLIGHT: Category = { name: m.landing_june_flight, icon: IoAirplane, color: TRAVEL.color };
/** From the top of a pillar down. */
const CATEGORIES = [FLIGHT, HEALTH, TRANSPORT, SHOPPING, FOOD, HOME];
const JUNE = 5;

const YEAR = [
  [0, 38_200, 41_320, 34_600, 86_400, 219_700],
  [0, 33_900, 36_100, 71_250, 79_100, 217_900],
  [0, 52_700, 44_870, 128_400, 93_800, 211_300],
  [0, 34_500, 74_610, 46_700, 88_300, 205_600],
  [0, 61_900, 43_940, 58_200, 101_700, 202_200],
  [186_400, 38_000, 62_300, 91_700, 128_600, 202_900],
  [0, 34_100, 39_250, 35_900, 82_600, 201_400],
  [0, 46_800, 51_180, 146_300, 90_400, 202_100],
  [0, 98_900, 43_600, 52_300, 89_500, 204_500],
  [0, 34_600, 36_030, 36_900, 74_300, 209_800],
  [0, 41_200, 57_260, 83_700, 95_200, 214_900],
  [0, 36_100, 45_760, 74_956, 107_700, 215_900],
].map((amounts) => {
  const parts = CATEGORIES.flatMap((category, i) => {
    const amount = amounts[i] ?? 0;
    return amount > 0 ? [{ category, amount: money(amount, KZT) }] : [];
  });
  return {
    parts,
    total: sumMoney(
      KZT,
      parts.map(({ amount }) => amount),
    ),
  };
});
const MOST = Math.max(...YEAR.map(({ total }) => total.units));

const monthName = (month: number) => {
  const name = dateFormat(getLocale(), { month: "long" }).format(new Date(2026, month, 1));
  return name.charAt(0).toUpperCase() + name.slice(1);
};

export function LandingJune() {
  const [open, setOpen] = useState(JUNE);
  return (
    <Column className="flex flex-col gap-6">
      <Words title={m.landing_june_title()} text={m.landing_june_text()} />
      <div className="flex h-120 sm:h-140">
        {YEAR.map(({ parts, total }, month) => {
          const isOpen = month === open;
          const name = monthName(month);
          return (
            <button
              key={month}
              type="button"
              aria-pressed={isOpen}
              aria-label={`${name}, ${tenge(total)}`}
              onClick={() => setOpen(month)}
              className={cn(
                "group flex min-w-0 cursor-pointer flex-col px-0.5 outline-none sm:px-1.5",
                "transition-[flex-grow] duration-400 ease-out motion-reduce:transition-none",
                isOpen ? "grow-12 basis-0 sm:grow-9 lg:grow-5" : "grow basis-0",
              )}
            >
              <span className="flex min-h-0 w-full flex-1 flex-col justify-end gap-3">
                <span
                  className={cn(
                    "h-8 self-start type-headline whitespace-nowrap tabular-nums",
                    !isOpen && "invisible w-0",
                  )}
                >
                  {tenge(total)}
                </span>
                <span
                  className={cn(
                    "flex w-full flex-col gap-0.75 overflow-clip rounded-2xl transition-opacity group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50 sm:rounded-3xl",
                    !isOpen && "opacity-50 group-hover:opacity-80",
                  )}
                  style={{ height: `${(total.units / MOST) * 88}%` }}
                >
                  {parts.map(({ category, amount }) => {
                    const Icon = category.icon;
                    return (
                      <span
                        key={category.color}
                        className="flex min-h-0 shrink basis-0 items-center gap-2 overflow-clip bg-(--part) px-2.5 type-label whitespace-nowrap text-surface sm:px-4 lg:px-5 lg:type-title"
                        style={part(category.color, ratio(amount, total) ?? 0)}
                      >
                        {isOpen && (
                          <>
                            <Icon className="size-5 shrink-0 max-lg:hidden" />
                            <span>{category.name()}</span>
                            <span className="ml-auto font-normal tabular-nums">
                              {tenge(amount)}
                            </span>
                          </>
                        )}
                      </span>
                    );
                  })}
                </span>
              </span>
              <span
                className={cn(
                  "w-full pt-3 type-label whitespace-nowrap",
                  isOpen ? "text-left" : "text-center font-normal text-muted-foreground",
                )}
              >
                {isOpen ? name : name.charAt(0)}
              </span>
            </button>
          );
        })}
      </div>
    </Column>
  );
}

/** A part of a pillar: its category's colour, and as tall as its share. */
const part = (color: string, share: number): React.CSSProperties & { "--part": string } => ({
  "--part": color,
  flexGrow: share,
});
