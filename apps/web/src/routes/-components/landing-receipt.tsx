import { cn } from "cn";
import { useState } from "react";
import { IoBasket, IoCafe } from "react-icons/io5";

import { money, ratio, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { KZT, tenge } from "../-lib/landing-demo.ts";
import { WIDTH } from "../-lib/landing-streams.ts";
import { Column, Words } from "./landing-parts.tsx";

// A receipt split by its items (DESIGN.md, Landing): each item is a stream as thick as its price, which
// runs into its category's. Pressing one sends it to the other category.

interface Item {
  readonly name: () => string;
  readonly price: Money;
}

const ITEMS: ReadonlyArray<Item> = [
  { name: m.landing_receipt_milk, price: money(1170.4, KZT) },
  { name: m.landing_receipt_bread, price: money(478.8, KZT) },
  { name: m.landing_receipt_apples, price: money(1276.8, KZT) },
  { name: m.landing_receipt_beans, price: money(2394, KZT) },
];
const COFFEE = ITEMS.slice(3);
const TOTAL = sumMoney(
  KZT,
  ITEMS.map(({ price }) => price),
);

const HEIGHT = 420;
/** The receipt's thickness, with the items a hair apart. */
const THICK = 340;
const HAIR = 3;
const TOP = (HEIGHT - THICK - HAIR * (ITEMS.length - 1)) / 2;
const thickness = (value: Money) => (ratio(value, TOTAL) ?? 0) * THICK;
/** Where the items turn towards their categories, and where they have arrived. */
const TURN = 800;
const JOIN = 1080;

const total = (items: ReadonlyArray<Item>) =>
  sumMoney(
    KZT,
    items.map(({ price }) => price),
  );
/** How far below its start a list's item is: the thickness of those before it. */
const above = (items: ReadonlyArray<Item>, item: Item) =>
  thickness(total(items.slice(0, items.indexOf(item))));

function stream(start: number, end: number, thick: number) {
  const half = (TURN + JOIN) / 2;
  // a hair taller where it has joined the others, so no seam shows between them
  const foot = end + thick + 1;
  return (
    `M0 ${start}L${TURN} ${start}C${half} ${start} ${half} ${end} ${JOIN} ${end}L${WIDTH} ${end}` +
    `L${WIDTH} ${foot}L${JOIN} ${foot}` +
    `C${half} ${foot} ${half} ${start + thick} ${TURN} ${start + thick}L0 ${start + thick}Z`
  );
}

const place = (y: number, height: number) => ({
  top: `${(y / HEIGHT) * 100}%`,
  height: `${(height / HEIGHT) * 100}%`,
});

export function LandingReceipt() {
  const [coffee, setCoffee] = useState(COFFEE);
  const groceries = ITEMS.filter((item) => !coffee.includes(item));
  const coffeeTop = HEIGHT - thickness(total(coffee));

  return (
    <div className="flex flex-col gap-10">
      <Column>
        <Words title={m.landing_receipt_title()} text={m.landing_receipt_text()} />
      </Column>
      <div className="relative h-88 sm:h-105">
        <svg
          aria-hidden
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
        >
          {ITEMS.map((item, i) => {
            const isCoffee = coffee.includes(item);
            const end = isCoffee ? coffeeTop + above(coffee, item) : above(groceries, item);
            return (
              <path
                key={item.price.units}
                d={stream(TOP + above(ITEMS, item) + HAIR * i, end, thickness(item.price))}
                className={cn(
                  "transition-[d,fill] duration-400 ease-out motion-reduce:transition-none",
                  isCoffee ? "fill-(--flow-1)" : "fill-(--flow-3)",
                )}
              />
            );
          })}
        </svg>
        {ITEMS.map((item, i) => {
          const isCoffee = coffee.includes(item);
          const Icon = isCoffee ? IoCafe : IoBasket;
          return (
            <button
              key={item.price.units}
              type="button"
              aria-label={`${item.name()}, ${tenge(item.price)}, ${isCoffee ? m.landing_coffee() : m.landing_groceries()}`}
              onClick={() => setCoffee(ITEMS.filter((of) => coffee.includes(of) !== (of === item)))}
              className="group absolute left-0 w-[58%] cursor-pointer text-left text-brand-foreground outline-none"
              style={place(TOP + above(ITEMS, item) + HAIR * i, thickness(item.price))}
            >
              <span className="flex h-full items-center gap-3 pr-2 pl-[max(--spacing(4),(100vw-(--spacing(300)))/2+--spacing(4))] type-title sm:pl-[max(--spacing(8),(100vw-(--spacing(300)))/2+--spacing(8))]">
                <span className="flex items-center gap-3 rounded-full group-hover:underline group-focus-visible:underline underline-offset-4">
                  <Icon className="size-5 shrink-0" />
                  {item.name()}
                </span>
                <span className="font-normal tabular-nums max-sm:hidden">{tenge(item.price)}</span>
              </span>
            </button>
          );
        })}
        <Category
          name={m.landing_groceries()}
          amount={total(groceries)}
          at={thickness(total(groceries)) / 2}
        />
        <Category name={m.landing_coffee()} amount={total(coffee)} at={(coffeeTop + HEIGHT) / 2} />
      </div>
    </div>
  );
}

/** What went to a category, on the end of its stream. */
function Category({ name, amount, at }: { name: string; amount: Money; at: number }) {
  if (amount.units === 0) {
    return null;
  }
  return (
    <Column
      className="pointer-events-none absolute inset-x-0 flex -translate-y-1/2 flex-col items-end text-brand-foreground sm:flex-row sm:items-baseline sm:justify-end sm:gap-3"
      style={{ top: `${(at / HEIGHT) * 100}%` }}
    >
      <span className="type-label sm:type-title">{name}</span>
      <span className="type-title tabular-nums sm:type-title">{tenge(amount)}</span>
    </Column>
  );
}
