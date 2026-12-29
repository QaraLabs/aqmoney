import { cn } from "cn";
import { IoBagHandle, IoBus, IoFastFood, IoFilm, IoHome, IoMedkit } from "react-icons/io5";
import type { IconType } from "react-icons";

import { IconChip } from "#/components/icon-chip.tsx";
import { formatPercent } from "#/lib/format-percent.ts";
import { formatMoney, money, ratio, sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

// What the app does, done by the scroll (DESIGN.md, Landing): a month of transactions lies about the
// sentence, then each goes to its category, and what is left is Overview's Spending, its ring and its
// list. The rows, discs and amounts are the app's own; the shops and sums are the demo's, invented,
// and the totals are theirs added up. The motion is the `landing-*` rules in styles.css. Without it (a
// browser without scroll timelines, less motion asked for, a low window) the page has the end of it.

const KZT = 10_543;
const CURRENCY = { shortTitle: "KZT" };
const tenge = (value: Money) => formatMoney(value, CURRENCY, getLocale());

interface Category {
  readonly name: () => string;
  readonly icon: IconType;
  readonly color: string;
}

const HOME: Category = { name: m.landing_category_home, icon: IoHome, color: "var(--category-8)" };
const SHOPPING: Category = {
  name: m.landing_category_shopping,
  icon: IoBagHandle,
  color: "var(--category-2)",
};
const FOOD: Category = {
  name: m.landing_category_food,
  icon: IoFastFood,
  color: "var(--category-3)",
};
const TRANSPORT: Category = {
  name: m.landing_category_transport,
  icon: IoBus,
  color: "var(--category-5)",
};
const HEALTH: Category = {
  name: m.landing_category_health,
  icon: IoMedkit,
  color: "var(--category-7)",
};
const LEISURE: Category = {
  name: m.landing_category_leisure,
  icon: IoFilm,
  color: "var(--category-6)",
};

type Place = readonly [x: number, y: number];

interface Payment {
  readonly category: Category;
  readonly payee: string;
  readonly amount: number;
  /** Where it lies, from the middle, in hundredths of the window. */
  readonly at: Place;
  /** The same on a phone, which has room for fewer. */
  readonly phone?: Place;
}

// In the order they leave: first those the sentence moves up over, last the ones that fill the row
// with the most.
const PAYMENTS: ReadonlyArray<Payment> = [
  { category: LEISURE, payee: "Kinopark", amount: 5394, at: [4, -40], phone: [10, -26] },
  { category: HEALTH, payee: "Invictus Fitness", amount: 25_000, at: [-13, -26] },
  { category: TRANSPORT, payee: "Helios", amount: 17_218, at: [16, -24], phone: [-46, -19] },
  { category: SHOPPING, payee: "Kaspi Shop", amount: 37_757, at: [-37, -27], phone: [-40, -31] },
  { category: FOOD, payee: "Magnum", amount: 5320, at: [-24, -41], phone: [-44, -43] },
  { category: HOME, payee: "Landlord", amount: 180_000, at: [31, -36], phone: [2, -38] },
  { category: FOOD, payee: "Coffee Boom", amount: 1119, at: [11, 24], phone: [-38, 23] },
  { category: TRANSPORT, payee: "Yandex Go", amount: 2350, at: [-41, 7] },
  { category: HEALTH, payee: "Europharma", amount: 6514, at: [36, 4] },
  { category: FOOD, payee: "Wolt", amount: 8176, at: [-29, 24], phone: [8, 29] },
  { category: SHOPPING, payee: "Kaspi Shop", amount: 20_866, at: [33, 22], phone: [4, 17] },
  { category: FOOD, payee: "Green Bazaar", amount: 4500, at: [-47, -12] },
  { category: LEISURE, payee: "Kinopark", amount: 4690, at: [-41, 38], phone: [-46, 46] },
  { category: TRANSPORT, payee: "Helios", amount: 18_838, at: [23, 39], phone: [-6, 41] },
  { category: FOOD, payee: "Small", amount: 9870, at: [38, -14] },
  { category: HOME, payee: "Alseco", amount: 23_456, at: [-9, 37], phone: [-45, 35] },
  { category: HOME, payee: "Technodom", amount: 8595, at: [-46, 22] },
];

/** Each category with what its payments come to and the last of them to arrive, the most first. */
const ROWS = [HOME, SHOPPING, FOOD, TRANSPORT, HEALTH, LEISURE]
  .map((category) => ({
    category,
    total: sumMoney(
      KZT,
      PAYMENTS.flatMap((payment) =>
        payment.category === category ? [money(payment.amount, KZT)] : [],
      ),
    ),
    last: PAYMENTS.map((payment) => payment.category).lastIndexOf(category),
  }))
  .sort((a, b) => b.total.units - a.total.units);
const TOTAL = sumMoney(
  KZT,
  ROWS.map(({ total }) => total),
);

/** Each category's share of the ring and where on it the share starts, both of 100. */
const ARCS = ROWS.map((row, i) => {
  const before = sumMoney(
    KZT,
    ROWS.slice(0, i).map(({ total }) => total),
  );
  return {
    ...row,
    share: (ratio(row.total, TOTAL) ?? 0) * 100,
    start: (ratio(before, TOTAL) ?? 0) * 100,
  };
});

type Vars = React.CSSProperties & Readonly<Record<`--${string}`, number>>;

const vars = (values: Vars): Vars => values;

export function LandingMonth() {
  return (
    <section data-slot="landing-month">
      <div data-slot="landing-stage" className="grid place-items-center px-4 sm:px-8">
        <div className="relative w-full max-w-116 lg:max-w-220">
          <div
            data-slot="landing-words"
            className="relative z-1 flex flex-col items-center justify-center gap-4 text-center max-lg:min-h-40 lg:h-38"
          >
            <h2 className="max-w-[20ch] text-[clamp(30px,2.2vw+18px,48px)] leading-[1.08] font-medium tracking-[-0.035em] text-balance">
              {m.landing_month_title()}
            </h2>
            <p
              data-slot="landing-arrival"
              className="max-w-[46ch] text-lg/relaxed text-balance text-muted-foreground"
            >
              {m.landing_month_text()}
            </p>
          </div>
          <div className="flex items-center max-lg:flex-col max-lg:gap-6 max-lg:pt-6 lg:justify-between lg:pt-14">
            <Ring />
            <ul className="w-full lg:w-116">
              {ROWS.map(({ category, total, last }) => (
                <Row key={category.color} category={category} total={total} last={last} />
              ))}
            </ul>
          </div>
        </div>
        {PAYMENTS.map((payment, i) => (
          <Chip
            key={`${payment.payee}${payment.amount}`}
            payment={payment}
            order={i}
            row={ROWS.findIndex(({ category }) => category === payment.category)}
          />
        ))}
      </div>
    </section>
  );
}

function Ring() {
  return (
    <div className="relative size-42 shrink-0 lg:size-84">
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        {ARCS.map(({ category, share, start, last }) => (
          <circle
            key={category.color}
            data-slot="landing-arc"
            cx={50}
            cy={50}
            r={43}
            pathLength={100}
            fill="none"
            stroke={category.color}
            strokeWidth={13}
            // a hair's gap between the shares, as the app's ring has
            strokeDasharray={`${share - 0.4} 100`}
            strokeDashoffset={-start}
            style={vars({ "--order": last })}
          />
        ))}
      </svg>
      <div
        data-slot="landing-arrival"
        className="absolute inset-0 flex flex-col items-center justify-center gap-1"
      >
        <span className="type-label text-muted-foreground">{m.overview_expenses()}</span>
        <span className="type-title tabular-nums lg:type-headline">{tenge(TOTAL)}</span>
      </div>
    </div>
  );
}

function Row({ category, total, last }: { category: Category; total: Money; last: number }) {
  const Icon = category.icon;
  return (
    <li
      data-slot="landing-row"
      className="flex h-11 items-center gap-3 lg:h-14"
      style={vars({ "--order": last })}
    >
      <IconChip color={category.color} className="max-lg:size-chip-sm max-lg:[&_svg]:size-4!">
        <Icon />
      </IconChip>
      <span className="flex-1 type-title">{category.name()}</span>
      <span className="text-muted-foreground tabular-nums">
        {formatPercent(ratio(total, TOTAL) ?? 0, getLocale())}
      </span>
      <span className="min-w-24 text-right type-title tabular-nums">{tenge(total)}</span>
    </li>
  );
}

/** One transaction on its way to its category's row. A picture of the motion, so it is not read out. */
function Chip({ payment, order, row }: { payment: Payment; order: number; row: number }) {
  const { category, payee, amount, at, phone } = payment;
  const Icon = category.icon;
  return (
    <div
      aria-hidden
      data-slot="landing-chip"
      className={cn("items-center gap-3 pr-5", !phone && "max-sm:hidden!")}
      style={vars({
        "--order": order,
        "--row": row,
        "--x": at[0],
        "--y": at[1],
        "--phone-x": phone?.[0] ?? 0,
        "--phone-y": phone?.[1] ?? 0,
      })}
    >
      <IconChip color={category.color}>
        <Icon />
      </IconChip>
      <span data-slot="landing-payment" className="flex flex-col whitespace-nowrap">
        <span className="type-title">{payee}</span>
        <span className="type-label text-muted-foreground tabular-nums">
          {tenge(money(amount, KZT))}
        </span>
      </span>
    </div>
  );
}
